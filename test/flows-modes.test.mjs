// Work modes x presets (12 v16 M3). A preset declares a default work mode, reads the session's
// mode (the memory_mode read) and runs on the stricter of the two, acting only on a mode the
// user set. The matrix runs every preset against every mode, every source (user, detected, none)
// and the skill-only fallback leg (the session's mode could not be read). Temp roots only.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { renderCodex } from "../src/flows/render-codex.mjs";
import { loadPack, renderPack, PACK_NAMES, PACKS_DIR } from "../src/flows/packs.mjs";
import { computeContext, offGrammar } from "../src/flows/context.mjs";
import { CORE_PRESETS, MODE_PRESETS, PRESET_MODES, STRICTNESS_ORDER, parseOverride, resolveRunMode } from "../src/flows/modes.mjs";
import { MODES, MODE_NAMES, STRICTNESS, combinedMeaning, label, meaning, strictest } from "../src/work-mode-core.mjs";
import * as WM from "../src/hooks/work-mode.mjs";
import { personalHits } from "../src/flows/packs.mjs";
import { PRODUCT } from "../src/product.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = loadSources();
const TREE = renderClaude(SRC);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "flows-modes-"));
const MODES_ONLY = MODE_NAMES.filter((m) => m !== "auto");
const SOURCES = ["user", "detected", "none"];
const rank = (modes) => Math.max(0, ...modes.map((m) => STRICTNESS[m] ?? 0));

// ---- the mapping (11 §4) --------------------------------------------------------------------

test("the default work mode per preset is the 11-MAP section 4 mapping", () => {
  const want = {
    build: [[], []],
    iterate: [["loop"], ["loop"]],
    critique: [["read-only"], ["read-only"]],
    parallel: [["plan-only"], ["parallel"]],
    fix: [[], []],
    project: [["plan-only"], ["part-by-part"]],
    "ship-it": [["read-only"], ["ship"]],
    "server-change": [["read-only"], []],
    tidy: [["read-only"], []],
    // the library's own defaults for the other pack presets
    "audit-sweep": [["part-by-part"], ["part-by-part"]],
    "figma-page": [["part-by-part"], ["part-by-part"]],
    refactor: [[], []],
    "ui-build": [[], []],
    // listed for the presets that come later
    session: [["read-only"], ["read-only"]],
    "status-snapshot": [["read-only"], ["read-only"]],
  };
  assert.deepEqual(Object.keys(PRESET_MODES).sort(), Object.keys(want).sort());
  for (const [p, [first, then]] of Object.entries(want)) {
    assert.deepEqual([PRESET_MODES[p].first, PRESET_MODES[p].then], [first, then], p);
    for (const m of [...first, ...then]) assert.ok(MODES_ONLY.includes(m), `${p}: ${m} is a real mode`);
  }
  // A default is never a permission: no preset default is a commit or push add-on on its own, and ship only follows a read-only gate.
  for (const [p, d] of Object.entries(PRESET_MODES)) assert.ok(!d.first.includes("ship") && !d.first.includes("commit-each"), p);
});

test("every shipped preset has a default, and its text carries it", () => {
  const core = SRC.presets.map((s) => s.name).sort();
  assert.deepEqual(core, [...CORE_PRESETS].sort());
  const packPresets = [];
  for (const name of PACK_NAMES) for (const it of loadPack(name, PACKS_DIR).items) if (it.kind === "preset") packPresets.push(it.id);
  assert.deepEqual([...MODE_PRESETS].sort(), [...core, ...packPresets].sort(), "the table covers exactly the presets that ship");
  for (const p of core) {
    const text = TREE[`skills/${p}/SKILL.md`];
    const d = PRESET_MODES[p];
    const a = d.first.length ? d.first.join(" + ") : "auto";
    const b = d.then.length ? d.then.join(" + ") : "auto";
    assert.ok(text.includes(`Default for this preset: ${a === b ? a : d.gate ? `${a} until ${d.gate}, then ${b}` : `${a}, then ${b}`}.`), `${p}: the default line`);
    assert.ok(text.includes("work-mode-line:"), `${p}: reads the line`);
    assert.ok(text.includes("`memory_mode`"), `${p}: the tool fallback`);
  }
  for (const name of PACK_NAMES) {
    const tree = renderPack(loadPack(name, PACKS_DIR));
    for (const it of loadPack(name, PACKS_DIR).items.filter((i) => i.kind === "preset")) {
      const text = tree[`skills/${it.id}/SKILL.md`];
      assert.match(text, /## Work mode \(read first\)/, it.id);
      assert.match(text, /Call the `memory_mode` tool \(get\) once/, it.id);
      assert.ok(text.indexOf("## Work mode") < text.indexOf("## Phases"), `${it.id}: the mode comes before the work`);
    }
    for (const it of loadPack(name, PACKS_DIR).items.filter((i) => i.kind !== "preset")) assert.doesNotMatch(tree[`skills/${it.id}/SKILL.md`], /Work mode \(read first\)/, `${it.id}: only presets`);
  }
});

// ---- the matrix: preset x mode x source x leg ------------------------------------------------

const SESSION_SETS = [...MODES_ONLY.map((m) => [m]), ["part-by-part", "commit-each"], ["plan-only", "loop"], ["step-through", "ship"], []];

test("matrix: every preset x session mode x source x readable leg obeys the three rules", () => {
  let cells = 0;
  for (const preset of Object.keys(PRESET_MODES)) {
    const def = PRESET_MODES[preset];
    const none = resolveRunMode({ preset });
    for (const modes of SESSION_SETS) {
      for (const source of SOURCES) {
        for (const readable of [true, false]) {
          cells++;
          const r = resolveRunMode({ preset, session: { modes, source }, readable });
          const tag = `${preset} / ${modes.join("+") || "auto"} / ${source} / ${readable ? "read" : "fallback"}`;
          assert.match(r.line, /^Mode: /, tag);
          const acted = readable && source === "user";
          // 1. user-set only: a detected or unread session mode changes nothing.
          if (!acted) {
            assert.deepEqual(r.phases.map((p) => p.modes), none.phases.map((p) => p.modes), `${tag}: only the default`);
            assert.equal(r.line.replace(/ \(.*$/, ""), none.line.replace(/ \(.*$/, ""), `${tag}: the same words`);
          }
          // the suggestion shows for a detected mode, and only then
          assert.equal(r.suggestion !== null, readable && source === "detected" && modes.length > 0, `${tag}: suggestion`);
          if (r.suggestion) {
            assert.deepEqual(r.suggestion, modes, tag);
            assert.match(r.suggestionLine, /^Suggestion: .* it is not applied\./, tag);
          } else assert.equal(r.suggestionLine, null, tag);
          // the fallback leg says so
          assert.equal(/the session's mode was not read/.test(r.line), !readable, `${tag}: the fallback note`);
          // 2 + 3. per phase: the stricter wins, and nothing is invented
          for (const [i, phase] of r.phases.entries()) {
            const defaults = i === 0 ? def.first : def.then;
            const pool = [...defaults, ...(acted ? modes : [])];
            for (const m of phase.modes) assert.ok(pool.includes(m), `${tag}: ${m} comes from an input`);
            // read-only beats every mode that writes; a gate (plan-only, guided) holds alongside it
            if (pool.includes("read-only")) assert.deepEqual(phase.modes, pool.filter((m) => ["read-only", "plan-only", "guided"].includes(m)).filter((m, i, a) => a.indexOf(m) === i).sort((a, b) => MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b)), `${tag}: read-only beats every writer`);
            // each input's strictest member survives (or is overruled by something stricter)
            for (const m of pool.filter((x) => STRICTNESS[x] > 0)) assert.ok(rank(phase.modes) >= STRICTNESS[m], `${tag}: ${m} is not loosened`);
            // origin: a mode only the user's session named is credited to the session, one only the default named to the default
            for (const m of phase.modes) {
              const fromDefault = defaults.includes(m);
              const fromSession = acted && modes.includes(m);
              const expect = fromSession ? "session" : fromDefault ? "default" : null;
              assert.equal(r.origin[m], expect, `${tag}: origin of ${m}`);
            }
          }
          // the first line names every active mode
          for (const m of new Set(r.phases.flatMap((p) => p.modes))) assert.ok(r.line.includes(m), `${tag}: the line names ${m}`);
        }
      }
    }
  }
  assert.ok(cells >= 15 * 14 * 3 * 2, `${cells} cells`);
});

test("a detected mode is a suggestion everywhere: the preset keeps its own default", () => {
  for (const preset of Object.keys(PRESET_MODES)) {
    for (const m of MODES_ONLY) {
      const r = resolveRunMode({ preset, session: { modes: [m], source: "detected" } });
      assert.deepEqual(r.phases.map((p) => p.modes), resolveRunMode({ preset }).phases.map((p) => p.modes), `${preset} + detected ${m}`);
      assert.equal(r.suggestion?.[0], m);
      assert.ok(r.suggestionLine.includes(m));
    }
  }
  // critique stays read-only whatever was noticed; a noticed nonstop never lifts it.
  assert.deepEqual(resolveRunMode({ preset: "critique", session: { modes: ["nonstop"], source: "detected" } }).phases[0].modes, ["read-only"]);
});

test("the stricter mode wins in both directions", () => {
  const modes = (preset, session, extra = {}) => resolveRunMode({ preset, session: { modes: session, source: "user" }, ...extra }).phases.map((p) => p.modes);
  // the session is stricter than the preset default
  assert.deepEqual(modes("iterate", ["step-through"]), [["step-through"], ["step-through"]], "step-through beats loop");
  assert.deepEqual(modes("fix", ["read-only"]), [["read-only"], ["read-only"]], "read-only over no default");
  assert.deepEqual(modes("parallel", ["read-only"]), [["plan-only", "read-only"], ["read-only"]], "a gate holds alongside read-only; the writer is dropped");
  assert.deepEqual(modes("project", ["guided"]), [["plan-only", "guided"], ["guided", "part-by-part"].sort((a, b) => MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b))]);
  // the preset default is stricter than the session
  assert.deepEqual(modes("critique", ["nonstop"]), [["read-only"], ["read-only"]], "a default read-only stays");
  assert.deepEqual(modes("critique", ["ship", "commit-each"]), [["read-only"], ["read-only"]]);
  assert.deepEqual(modes("iterate", ["nonstop"]), [["loop"], ["loop"]], "loop is stricter than nonstop");
  assert.deepEqual(modes("project", ["nonstop"]), [["plan-only", "nonstop"], ["part-by-part"]], "part-by-part is stricter than nonstop");
  // the same rank sits together
  assert.deepEqual(modes("iterate", ["parallel"]), [["loop", "parallel"], ["loop", "parallel"]]);
  // add-ons never loosen and never tighten
  assert.deepEqual(modes("build", ["ship"]), [["ship"], ["ship"]]);
});

// ---- the combined meanings ------------------------------------------------------------------

test("plan-only + loop and part-by-part + commit-each are encoded", () => {
  assert.deepEqual(strictest(["plan-only", "loop"]).modes, ["plan-only", "loop"]);
  assert.deepEqual(strictest(["part-by-part", "commit-each"]).modes, ["part-by-part", "commit-each"]);
  assert.match(combinedMeaning(["plan-only", "loop"]), /revise the plan.*no critical or high finding.*approval/);
  assert.match(combinedMeaning(["part-by-part", "commit-each"]), /one commit.*stage files by name, never push/);
  assert.equal(combinedMeaning(["part-by-part", "loop"]), null);
  assert.match(meaning(["plan-only", "loop"]), /together, plan-only \+ loop: revise the plan/);
  assert.match(WM.statusLine(["part-by-part", "commit-each"], { source: "user" }), /together, part-by-part \+ commit-each: the big-build rhythm/);
  // iterate under a user-set plan-only is the plan-review loop; project under commit-each is the build rhythm
  assert.deepEqual(resolveRunMode({ preset: "iterate", session: { modes: ["plan-only"], source: "user" } }).phases[0].modes, ["plan-only", "loop"]);
  assert.deepEqual(resolveRunMode({ preset: "project", session: { modes: ["commit-each"], source: "user" } }).phases[1].modes, ["part-by-part", "commit-each"]);
  // the combined text never grants a commit or a push
  for (const t of Object.values(WM.COMBINED)) assert.doesNotMatch(t, /\b(?:may|can|allowed to|permission to) (?:commit|push|deploy)/i);
  // and the 2-line context stays short with it
  const c = WM.contextLines(["part-by-part", "commit-each"], { changed: true });
  assert.ok(c.split("\n").length <= 2 && c.includes(WM.HARD_RULE) && c.length <= 760, `${c.length}`);
});

// ---- the one-word override ------------------------------------------------------------------

test("a one-word override: parsed, applied to one run, never saved, never looser", () => {
  assert.deepEqual(parseOverride("mode:plan-only add a parser"), { override: "plan-only", rest: "add a parser", ignored: null });
  assert.deepEqual(parseOverride("  mode:READ-ONLY"), { override: "read-only", rest: "", ignored: null });
  assert.deepEqual(parseOverride("mode:turbo fix it"), { override: null, rest: "fix it", ignored: "turbo" });
  assert.deepEqual(parseOverride("mode:auto x").override, null, "auto is no mode");
  assert.deepEqual(parseOverride("fix mode:plan-only"), { override: null, rest: "fix mode:plan-only", ignored: null }, "only the first word");
  // it tightens a default
  const r = resolveRunMode({ preset: "build", override: "plan-only" });
  assert.deepEqual(r.phases[0].modes, ["plan-only"]);
  assert.match(r.line, /plan-only \(from this run's override\)/);
  // it never loosens: a read-only default and a user's read-only both stay
  assert.deepEqual(resolveRunMode({ preset: "critique", override: "nonstop" }).phases[0].modes, ["read-only"]);
  assert.deepEqual(resolveRunMode({ preset: "build", session: { modes: ["read-only"], source: "user" }, override: "ship" }).phases[0].modes, ["read-only"]);
  // an unknown word is ignored and said so
  assert.match(resolveRunMode({ preset: "build", override: "turbo", overrideIgnored: "turbo" }).line, /an unknown override word was ignored/);

  // Reset at the end of the run: the session's record is untouched, and the next run starts from it again.
  const root = tmp();
  const cwd = path.join(root, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  WM.promptStep({ prompt: `/${PRODUCT.plugin}:mode part-by-part`, session: "s1", host: "claude", typed: true, root, cwd });
  const file = path.join(root, "state", "work-modes");
  const before = fs.readdirSync(file).sort().map((f) => [f, fs.readFileSync(path.join(file, f), "utf8")]);
  const session = () => WM.readSessionMode(cwd, { root });
  const run1 = resolveRunMode({ preset: "fix", session: session(), override: "step-through" });
  assert.deepEqual(run1.phases[0].modes, ["step-through"]);
  assert.match(run1.line, /^Mode: step-through \(from this run's override; part-by-part dropped/);
  const after = fs.readdirSync(file).sort().map((f) => [f, fs.readFileSync(path.join(file, f), "utf8")]);
  assert.deepEqual(after, before, "the override wrote nothing");
  const run2 = resolveRunMode({ preset: "fix", session: session() });
  assert.deepEqual(run2.phases[0].modes, ["part-by-part"], "the next run is back to the session's mode");
  assert.doesNotMatch(run2.line, /override/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["part-by-part"]);
  fs.rmSync(root, { recursive: true, force: true });
});

// ---- the facts block: the context leg ---------------------------------------------------------

function ctx(preset, { setup, root = tmp() } = {}) {
  const project = path.join(root, "proj");
  fs.mkdirSync(project, { recursive: true });
  const adRoot = path.join(root, ".agent-daemon");
  fs.mkdirSync(adRoot, { recursive: true });
  setup?.({ root: adRoot, cwd: project });
  const { lines } = computeContext({ project, home: root, root: adRoot, env: { PATH: process.env.PATH, AD_ROOT: adRoot }, preset, measured: null });
  return { lines, rows: lines.filter((l) => /^work-mode/.test(l)), root };
}
const say = (prompt, root, cwd, session = "c1") => WM.promptStep({ prompt, session, host: "claude", typed: true, root, cwd });

test("context leg: the facts block carries the session's mode, its source and the first line, for each source", () => {
  for (const preset of CORE_PRESETS) {
    // user-set
    let c = ctx(preset, { setup: ({ root, cwd }) => say(`/${PRODUCT.plugin}:mode plan-only`, root, cwd) });
    assert.equal(offGrammar(c.lines).length, 0, `${preset}: on grammar`);
    assert.equal(c.rows[0], "work-mode: session=plan-only source=user read=yes", preset);
    assert.equal(c.rows[1], `work-mode-line: ${resolveRunMode({ preset, session: { modes: ["plan-only"], source: "user" } }).line}`, preset);
    assert.equal(c.rows.length, 2);
    fs.rmSync(c.root, { recursive: true, force: true });
    // detected: shown as a suggestion, not acted on
    c = ctx(preset, { setup: ({ root, cwd }) => say("plan first please", root, cwd) });
    assert.equal(c.rows[0], "work-mode: session=plan-only source=detected read=yes", preset);
    assert.equal(c.rows[1], `work-mode-line: ${resolveRunMode({ preset }).line}`, `${preset}: a detected mode changes nothing`);
    assert.equal(c.rows[2], "work-mode-suggest: plan-only", preset);
    fs.rmSync(c.root, { recursive: true, force: true });
    // no mode set
    c = ctx(preset, { setup: ({ root, cwd }) => say("hello", root, cwd) });
    assert.equal(c.rows[0], "work-mode: session=auto source=none read=yes", preset);
    fs.rmSync(c.root, { recursive: true, force: true });
    // no session recorded yet, or a corrupt record: the fallback leg
    c = ctx(preset);
    assert.equal(c.rows[0], "work-mode: session=auto source=none read=no", preset);
    assert.match(c.rows[1], /the session's mode was not read\)$/, preset);
    fs.rmSync(c.root, { recursive: true, force: true });
    c = ctx(preset, { setup: ({ root, cwd }) => {
      say(`/${PRODUCT.plugin}:mode read-only`, root, cwd);
      const dir = path.join(root, "state", "work-modes");
      for (const f of fs.readdirSync(dir).filter((x) => x !== "current.json")) fs.writeFileSync(path.join(dir, f), "{not json");
    } });
    assert.equal(c.rows[0], "work-mode: session=auto source=none read=no", `${preset}: corrupt record`);
    fs.rmSync(c.root, { recursive: true, force: true });
  }
  // no --preset (or a preset that is not a core one): the block is unchanged
  assert.deepEqual(ctx(null).rows, []);
  assert.deepEqual(ctx("prove").rows, []);
});

test("context rows: every combination matches the grammar and carries only enumerated words", () => {
  for (const preset of CORE_PRESETS) {
    for (const modes of SESSION_SETS) {
      for (const source of SOURCES) {
        const rows = [];
        const root = tmp();
        const cwd = path.join(root, "p");
        fs.mkdirSync(cwd, { recursive: true });
        const rec = WM.writeMode("g", modes, source === "none" ? "user" : source, { root });
        assert.ok(rec);
        WM.noteCurrentSession("g", cwd, { root });
        const c = computeContext({ project: cwd, home: root, root, env: { PATH: process.env.PATH, AD_ROOT: root }, preset, measured: null });
        rows.push(...c.lines.filter((l) => /^work-mode/.test(l)));
        assert.deepEqual(offGrammar(c.lines), [], `${preset} ${modes} ${source}`);
        assert.ok(c.lines[0] === "flows-context: 1", "the block was not replaced by an error");
        for (const r of rows) assert.doesNotMatch(r, /[`$"<>&|]/, r);
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
  }
});

// ---- the skill-only fallback leg (no facts block, no tool) -----------------------------------

test("skill-only fallback: the text alone gives the default, the rule, the override and the first line", () => {
  const renders = { claude: TREE, codex: renderCodex(SRC) };
  for (const [host, tree] of Object.entries(renders)) {
    for (const preset of CORE_PRESETS) {
      const key = host === "claude" ? `skills/${preset}/SKILL.md` : `skills/flow-${preset}/SKILL.md`;
      const text = tree[key];
      assert.ok(text, `${host}/${preset}`);
      assert.match(text, /## Work mode \(first, before anything else\)/, `${host}/${preset}`);
      assert.match(text, /Without the rows \(the block is off or errored\): call `memory_mode` \(get\)/, `${host}/${preset}`);
      assert.match(text, /run on the default above/, `${host}/${preset}`);
      assert.match(text, /Act only on a mode the user set/, `${host}/${preset}`);
      assert.match(text, /A mode noticed in a prompt \(`source=detected`\) is only the suggestion/, `${host}/${preset}`);
      assert.match(text, /The stricter mode wins: read-only > guided > plan-only > step-through > part-by-part, loop and parallel \(equal\) > nonstop/, `${host}/${preset}`);
      assert.match(text, /One-word override: when the arguments start with `mode:<name>`/, `${host}/${preset}`);
      assert.match(text, /it ends with the run/, `${host}/${preset}`);
      assert.match(text, new RegExp(WM.HARD_RULE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `${host}/${preset}`);
      assert.match(text, /Workflow agents never read the mode\. Pass the final modes to the workflow as its `mode` argument/, `${host}/${preset}`);
    }
  }
  // the printed order is the one the code uses
  assert.deepEqual(STRICTNESS_ORDER.slice(0, 3), ["read-only", "guided", "plan-only"]);
  // and with no facts block the resolver is the default alone, with the note
  for (const preset of CORE_PRESETS) {
    const r = resolveRunMode({ preset, readable: false, session: { modes: ["read-only"], source: "user" } });
    assert.deepEqual(r.phases.map((p) => p.modes), resolveRunMode({ preset }).phases.map((p) => p.modes), preset);
    assert.match(r.line, /the session's mode was not read/);
  }
});

// ---- workflows: the main thread passes the mode as an arg --------------------------------------

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
async function runWorkflow(name, args) {
  const body = TREE[`workflows/${name}.js`].replace(/^export const meta = .*\n/, "");
  const calls = [];
  const agent = async (prompt, opts) => {
    calls.push({ prompt, opts });
    return "ok\nCONFIRMED-BLOCKING: 0\nSTOP";
  };
  const parallel = async (fns) => Promise.all(fns.map((f) => f()));
  let error;
  try {
    await new AsyncFunction("args", "agent", "parallel", body)(args, agent, parallel);
  } catch (e) {
    error = e;
  }
  return { calls, error };
}
const WROOT = "/tmp/repo/.claude/worktrees/flows-r00001";
const wargs = (extra = {}) => ({ runId: "r00001", pointerCheck: '"/plugin/scripts/flows-pointer-check"', root: WROOT, meta: `${WROOT}/.flows-meta`, base: "a".repeat(40), session: "sonnet", profile: "default", checks: ["npm test"], ...extra });

test("workflow arg: the final modes reach every agent's brief; unknown names and non-lists are dropped", async () => {
  const a = await runWorkflow("critique-run", wargs({ mode: ["read-only"] }));
  assert.equal(a.error, undefined, a.error?.message);
  assert.ok(a.calls.length > 0);
  for (const c of a.calls) assert.ok(c.prompt.includes(`Work mode for this run: read-only. ${WM.HARD_RULE}`), "every brief carries it");
  const b = await runWorkflow("critique-run", wargs({ mode: ["plan-only", "loop", "turbo", "auto", "x y"] }));
  assert.ok(b.calls[0].prompt.includes("Work mode for this run: plan-only + loop."));
  assert.ok(!b.calls[0].prompt.includes("turbo"));
  const c = await runWorkflow("critique-run", wargs({ mode: "part-by-part commit-each" }));
  assert.ok(c.calls[0].prompt.includes("Work mode for this run: part-by-part + commit-each."));
  for (const none of [wargs(), wargs({ mode: [] }), wargs({ mode: 7 }), wargs({ mode: ["turbo"] })]) {
    const r = await runWorkflow("critique-run", none);
    assert.ok(!r.calls[0].prompt.includes("Work mode for this run"), "auto adds nothing");
  }
  assert.match(TREE["skills/critique/SKILL.md"], /- `mode`: the work modes you decided on/);
});

// ---- the spike: can a workflow agent read memory_mode? -----------------------------------------

test("spike: the flow roles cannot reach the tool; a default workflow agent could, but only for the server's own project folder", () => {
  // 15-SPIKE-FB-VX measured live: a default workflow subagent reached an MCP tool, a flow:tester did not (its tools: list has no MCP tool).
  for (const r of SRC.roles) {
    const tools = r.front.tools ?? [];
    assert.ok(tools.every((t) => !/^mcp__/.test(t) && t !== "memory_mode"), `${r.name} lists no MCP tool: ${tools.join(", ")}`);
  }
  // And the tool answers for the folder its server runs in: a worktree gets no session. So the main thread reads it and passes it as an arg.
  const home = tmp();
  const cwd = path.join(home, "proj");
  const worktree = path.join(home, "proj", ".claude", "worktrees", "flows-r1");
  fs.mkdirSync(worktree, { recursive: true });
  const ad = path.join(home, ".agent-daemon");
  say(`/${PRODUCT.plugin}:mode read-only`, ad, cwd, "w1");
  const server = fileURLToPath(new URL("../src/mcp/memory-server.mjs", import.meta.url));
  const ask = (dir) => {
    const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: ad };
    delete env.CLAUDE_PROJECT_DIR;
    const msgs = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "memory_mode", arguments: {} } },
    ];
    const r = spawnSync(process.execPath, [server], { cwd: dir, env, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8", timeout: 30_000 });
    return JSON.parse(r.stdout.split("\n").filter(Boolean).find((l) => JSON.parse(l).id === 2)).result.content[0].text;
  };
  assert.match(ask(cwd), /work mode read-only \(set by you\)/, "the main thread's server sees the user's mode and its source");
  assert.match(ask(worktree), /No session recorded for this project yet/, "a server started in a run's workspace does not");
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // a temp folder left behind
  }
});

test("memory_mode says where the mode came from: set by you, or noticed in a prompt", () => {
  const root = tmp();
  const cwd = path.join(root, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  say("plan first", root, cwd, "t1");
  assert.match(WM.modeTool({}, { cwd, root }), /work mode plan-only \(noticed in your prompt: a suggestion until you set it\)/);
  say(`/${PRODUCT.plugin}:mode loop`, root, cwd, "t1");
  assert.match(WM.modeTool({}, { cwd, root }), /work mode loop \(set by you\)/);
  assert.deepEqual({ ...WM.readSessionMode(cwd, { root }), session: undefined }, { session: undefined, modes: ["loop"], source: "user", readable: true });
  say("hello", root, cwd, "t2");
  assert.deepEqual(WM.readSessionMode(cwd, { root }), { session: "t2", modes: [], source: "none", readable: true });
  fs.rmSync(root, { recursive: true, force: true });
});

// ---- the phrase table -------------------------------------------------------------------------

test("phrase table: plain English only; your own phrasings live in your own file", () => {
  const src = fs.readFileSync(path.join(ROOT, "src", "hooks", "work-mode.mjs"), "utf8");
  const table = src.slice(src.indexOf("const PHRASES = ["), src.indexOf("const esc ="));
  for (const h of personalHits("work-mode.mjs", table)) assert.fail(`${h.rule}: ${h.text}`);
  // none of the phrases the library's owner used, which the first built table had
  for (const bad of ["go on", "plan out first", "give me cmd", "sequence wise", "commit and next", "push aur", "khud", "bas check", "ek ek", "bina ruke", "untill"]) {
    assert.ok(!table.includes(`"${bad}`) && !table.includes(bad + '"'), `built-in table holds ${bad}`);
  }
  for (const f of ["test/work-mode.test.mjs", "README.md", "src/hooks/work-mode.mjs", "src/work-mode-core.mjs", "src/flows/modes.mjs"]) {
    for (const h of personalHits(f, fs.readFileSync(path.join(ROOT, f), "utf8"))) if (["hinglish", "devanagari"].includes(h.rule)) assert.fail(`${f}:${h.line} ${h.rule}: ${h.text}`);
  }
  // generic English trigger words still work
  for (const [prompt, want] of Object.entries({ "plan first": ["plan-only"], "just check": ["read-only"], "one by one": ["part-by-part"], "keep going": ["nonstop"], "use subagents": ["parallel"], "push it": ["ship"] })) assert.deepEqual(WM.detectModes(prompt), want, prompt);
  // a table with no file reads nothing: detectModes takes the extra phrases as an argument
  assert.deepEqual(WM.detectModes("bit by bit please"), []);
});

test("phrase table: the user's own file adds phrases for known modes only, and bad content adds nothing", () => {
  const root = tmp();
  const file = path.join(root, "work-mode-phrases.json");
  assert.deepEqual(WM.loadUserPhrases({ root }), [], "no file");
  fs.writeFileSync(file, JSON.stringify({ "part-by-part": ["Bit  by bit", "xx"], nonstop: ["do not wait for me"], auto: ["whatever"], turbo: ["fast"], loop: "no", ship: [7, "x".repeat(80)] }));
  assert.deepEqual(WM.loadUserPhrases({ root }), [["part-by-part", ["bit by bit"]], ["nonstop", ["do not wait for me"]]]);
  const extra = WM.loadUserPhrases({ root });
  assert.deepEqual(WM.detectModes("do it bit by bit", { extra }), ["part-by-part"]);
  assert.deepEqual(WM.detectModes("do not wait for me", { extra }), ["nonstop"]);
  assert.deepEqual(WM.detectModes("whatever", { extra }), []);
  // through the prompt hook, the file is read from the ad root, and a noticed mode is still only detected
  const cwd = path.join(root, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  const r = WM.promptStep({ prompt: "please do it bit by bit", session: "u1", host: "claude", typed: true, root, cwd });
  assert.match(r.context, /Work mode: part-by-part/);
  assert.equal(WM.readMode("u1", { root }).source, "detected");
  for (const bad of ["[]", "null", "{not json", '"x"', JSON.stringify({ nonstop: { a: 1 } })]) {
    fs.writeFileSync(file, bad);
    assert.deepEqual(WM.loadUserPhrases({ root }), [], bad);
  }
  fs.rmSync(root, { recursive: true, force: true });
});

// ---- workspace is not a mode --------------------------------------------------------------------

test("the word mode never names flows' workspace setting in shipped text; the run setting is --workspace", () => {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.(md|js|mjs|json|toml)$/.test(e.name)) files.push(p);
    }
  };
  for (const d of ["flows", "test/golden/flows", "src/flows"]) walk(d);
  const hits = [];
  for (const f of files) {
    if (f === "src/flows/codex-sources-data.mjs" || f.endsWith("-data.mjs")) continue;
    fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").forEach((line, i) => {
      if (/\b(?:workspace|worktree|in[- ]place|main-thread)\s+modes?\b|\bmodes?\s+(?:workspace|worktree)\b|--mode\s+workspace|--mode workspace\|critique/i.test(line)) hits.push(`${f}:${i + 1} ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, []);
  const state = fs.readFileSync(path.join(ROOT, "src/flows/state.mjs"), "utf8");
  assert.match(state, /\[--workspace workspace\|critique\|main-thread\]/);
  assert.doesNotMatch(state, /opt\(args, "--mode"\)/);
  // the same sweep over the work-mode text finds the other direction: work mode text never says workspace
  for (const t of Object.values(MODES)) assert.doesNotMatch(t, /workspace/i);
});

test("the mode partial and the pack block say work mode, never workspace, and carry no he or she", () => {
  const part = fs.readFileSync(path.join(ROOT, "flows/parts/mode.md"), "utf8");
  assert.doesNotMatch(part, /workspace/i);
  assert.deepEqual(personalHits("flows/parts/mode.md", part), []);
  assert.ok(label(["plan-only", "loop"]) === "plan-only + loop");
});

// ---- user-set only: where the source comes from ------------------------------------------------

test("only an unambiguous user source is acted on: an unknown source, a missing one and a record with none count as no user mode", () => {
  for (const source of ["bogus", "", null, undefined, "USER", 1]) {
    const r = resolveRunMode({ preset: "build", session: { modes: ["read-only"], source } });
    assert.deepEqual(r.phases[0].modes, [], `source ${JSON.stringify(source)}`);
    assert.equal(r.suggestion, null);
  }
  // a record written without a source (an older file) reads as none, and a preset ignores it
  const root = tmp();
  const cwd = path.join(root, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  WM.noteCurrentSession("legacy", cwd, { root });
  const dir = path.join(root, "state", "work-modes");
  WM.writeMode("legacy", ["read-only"], "user", { root });
  const file = fs.readdirSync(dir).find((x) => x !== "current.json");
  const rec = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  delete rec.source;
  fs.writeFileSync(path.join(dir, file), JSON.stringify(rec));
  const s = WM.readSessionMode(cwd, { root });
  assert.deepEqual([s.modes, s.source, s.readable], [["read-only"], "none", true]);
  assert.deepEqual(resolveRunMode({ preset: "build", session: s }).phases[0].modes, [], "a record with no source is not acted on");
  fs.rmSync(root, { recursive: true, force: true });
});

test("the command and the memory_mode tool both set the user source; a noticed phrase sets detected", () => {
  const root = tmp();
  const cwd = path.join(root, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  say("hello", root, cwd, "src1");
  assert.equal(WM.readSessionMode(cwd, { root }).source, "none");
  say("just check please", root, cwd, "src1");
  assert.equal(WM.readSessionMode(cwd, { root }).source, "detected");
  WM.modeTool({ action: "set", mode: "plan-only" }, { cwd, root });
  assert.deepEqual([WM.readSessionMode(cwd, { root }).modes, WM.readSessionMode(cwd, { root }).source], [["plan-only"], "user"], "the tool is an explicit user step");
  say("just check please", root, cwd, "src1");
  assert.equal(WM.readSessionMode(cwd, { root }).source, "user", "a noticed phrase never replaces a user's mode");
  say(`/${PRODUCT.plugin}:mode off`, root, cwd, "src1");
  assert.deepEqual(WM.readSessionMode(cwd, { root }).modes, []);
  say(`/${PRODUCT.plugin}:mode loop`, root, cwd, "src1");
  assert.equal(WM.readSessionMode(cwd, { root }).source, "user", "the command");
  fs.rmSync(root, { recursive: true, force: true });
});
