// packs-2 P0.1a: the step tables (hooks/step-table.mjs) and what is derived from them. The behaviour itself is held by the
// dispatch-table-golden-*, routes-set-equality, adopt-golden and hooks-json-golden tests; these check the tables' own contract.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PHASES, STEP_TABLE, STOP_DEADLINE_MS, TYPED_HANDLERS, SESSION_START_TAIL, allRows, ownOnlySteps, rowsFor, runRows } from "../src/hooks/step-table.mjs";
import { OWN_ONLY_STEPS, ROUTES, legacyRunsStep } from "../src/hooks/routes.mjs";
import { STEPS, runStopSteps, stopDeadline } from "../src/hooks/stop-steps.mjs";
import { dispatchHook } from "../src/api/hooks.mjs";
import { stopStep } from "../src/verify/stop.mjs";
import { fakeAdEnv } from "../testkit/fake-ad.mjs";

const ROW_KEYS = ["id", "name", "own", "hosts", "matcher", "plugin", "selfSkip", "minLeftMs", "after", "run"].sort();

test("step-table: every row has the documented shape, a core id and a unique name per event", () => {
  for (const [event, rows] of Object.entries(STEP_TABLE)) {
    assert.ok(Object.isFrozen(rows), `${event} is frozen`);
    assert.equal(new Set(rows.map((r) => r.name)).size, rows.length, `${event}: names are unique`);
    for (const r of rows) {
      assert.deepEqual(Object.keys(r).sort(), ROW_KEYS, `${event}/${r.name}`);
      // core rows carry `core.<name>`; a pack's rows (packs/step-rows.mjs, or inline for the evolve pack) carry `<pack>.<name>`
      assert.match(r.id, /^(core|handoff|evolve|plan)\./);
      assert.equal(r.id, `${r.id.split(".")[0]}.${r.name}`);
      assert.equal(typeof r.run, "function");
      assert.ok(r.hosts === null || Array.isArray(r.hosts));
      assert.ok(r.matcher === null || Array.isArray(r.matcher));
      assert.ok([null, true, false].includes(r.plugin));
    }
  }
  for (const [event, phase] of Object.entries(PHASES)) assert.equal(phase.core.id, `core.${event === "prompt.submit" ? "prompt-submit" : "session-start"}`);
});

test("step-table: the typed handlers hold what the packs registered (the handoff's command, the skill log's observer, which never claims a prompt); the session-start tail holds the pack group and the skill index builder", () => {
  assert.deepEqual(TYPED_HANDLERS.map((h) => h.name), ["handoff-typed", "skill-log-prompt"]);
  assert.deepEqual(SESSION_START_TAIL.map((h) => h.name), ["packs-group", "skill-index-refresh"]);
  assert.ok(SESSION_START_TAIL.every((h) => typeof h.run === "function"));
  assert.equal(PHASES["prompt.submit"].typedHandlers, TYPED_HANDLERS);
  assert.equal(PHASES["session.start"].tail, SESSION_START_TAIL);
});

test("step-table: the table module imports only the packs' data-only row manifest (rows are lazy)", () => {
  const src = fs.readFileSync(new URL("../src/hooks/step-table.mjs", import.meta.url), "utf8");
  assert.deepEqual(src.match(/^import .*$/gm), ['import { PACK_ROWS, PACK_TYPED_HANDLERS } from "../packs/step-rows.mjs";'], "one static import: the manifest");
  const rows = fs.readFileSync(new URL("../src/packs/step-rows.mjs", import.meta.url), "utf8");
  assert.equal(rows.match(/^import\s/gm), null, "the manifest has no static import: every hook event reads it, tool.before included");
  for (const m of rows.matchAll(/import\(["']([^"']+)["']\)/g)) assert.match(m[1], /^\.\.?\//, "a lazy import of a project file");
  for (const m of src.matchAll(/import\(["']([^"']+)["']\)/g)) assert.match(m[1], /^\.\.?\//, "a lazy import of a project file");
});

test("step-table: OWN_ONLY_STEPS comes from the own rows", () => {
  assert.deepEqual([...OWN_ONLY_STEPS].sort(), ownOnlySteps().sort());
  assert.deepEqual(
    allRows()
      .filter((r) => r.own)
      .map((r) => `${r.name}`)
      .sort(),
    ["skill-log", "verify-guard", "verify-recorder", "wrapup-mark", "wrapup-snapshot", "wrapup-stop"],
  );
});

test("step-table: each row is a step its route serves (ROUTES and the tables agree)", () => {
  const routeSteps = (event) => ROUTES.filter((r) => !r.ad && r.event === event).flatMap((r) => [...r.steps, ...Object.keys(r.stepMatchers ?? {})]);
  // verify-stop is the Stop chain's first step: ROUTES names the chain by its wrap-up step, which also carries the verify check.
  // work-mode-ask is the plugin entry's copy of the ask ad's rules-check step makes: it is no route of its own.
  // skill-log (the evolve pack) is served by the plugin's own hooks.json entries (a Skill matcher, UserPromptExpansion and a Read with the host's `if` filter),
  // which ROUTES cannot express: test/skill-log-install.test.mjs holds that file to the row.
  const notRouted = new Set(["verify-stop", "work-mode-ask", "skill-log"]);
  for (const [event, rows] of Object.entries(STEP_TABLE)) {
    for (const r of rows) {
      if (notRouted.has(r.name)) continue;
      // A pack's rows ride on their event's existing route: the dispatcher runs the whole table there, so no ROUTES row (and no hooks.json entry) names them.
      if (!r.id.startsWith("core.")) continue;
      assert.ok(routeSteps(event).includes(r.name), `${event}/${r.name} is named by a ROUTES row of ${event}`);
      const spec = ROUTES.find((x) => x.event === event && x.stepMatchers?.[r.name]);
      if (r.matcher && spec) assert.deepEqual([...r.matcher], spec.stepMatchers[r.name], `${r.name}: the same tools`);
    }
  }
  for (const [event, phase] of Object.entries(PHASES)) assert.ok(ROUTES.some((r) => r.event === event), `${event} has a route (core row ${phase.core.name})`);
});

test("step-table: rowsFor filters by host, plugin entry and tool, and an odd event name is no event", () => {
  assert.deepEqual(rowsFor("tool.after", { tool: "CronCreate" }).map((r) => r.name), ["scheduled-hashes"]);
  assert.deepEqual(rowsFor("tool.after", { tool: "Bash" }).map((r) => r.name), ["verify-recorder"]);
  assert.deepEqual(rowsFor("tool.after", { tool: "Read" }), []);
  assert.deepEqual(rowsFor("tool.before", { plugin: true, host: "claude" }).map((r) => r.name), ["rules-check", "work-mode-ask", "verify-guard", "plan-guard"]);
  assert.deepEqual(rowsFor("tool.before", { plugin: true, host: "other" }).map((r) => r.name), ["rules-check", "verify-guard", "plan-guard"], "the plugin's PreToolUse entry is Claude's alone");
  assert.deepEqual(rowsFor("tool.before", { plugin: false }).map((r) => r.name), ["rules-check", "verify-guard", "plan-guard"], "ad's entry makes the ask inside its rules check");
  for (const odd of ["constructor", "__proto__", "toString", "hasOwnProperty", "no.such.event", "skill.use"]) assert.deepEqual(rowsFor(odd), []);
});

test("runRows: a row the plugin's copy leaves to ad's entry is skipped; selfSkip rows ask for themselves", async () => {
  const ran = [];
  const asked = [];
  const ctx = { host: "claude", pluginSkips: async (name) => (asked.push(name), name === "a") };
  const rows = [
    { name: "a", selfSkip: false, run: async () => ran.push("a") },
    { name: "b", selfSkip: false, run: async () => ran.push("b") },
    { name: "c", selfSkip: true, run: async () => ran.push("c") },
  ];
  await runRows(rows, ctx);
  assert.deepEqual(ran, ["b", "c"]);
  assert.deepEqual(asked, ["a", "b"], "c was never asked about by the runner");
});

test("stop-steps-order: verify's step first, then the wrap-up's, the handoff draft last; a block from the first beats the second", async () => {
  assert.deepEqual(STEPS.map((s) => s.name), ["verify-stop", "wrapup-stop", "plan-stop", "handoff-draft"]);
  const ran = [];
  const mk = (name, r) => ({ name, run: async () => (ran.push(name), r) });
  const out = await runStopSteps({ input: { session_id: "x" }, cwd: "/", env: {} }, [mk("a", { systemMessage: "line a" }), mk("b", { decision: "block", reason: "r", systemMessage: "line b" }), mk("c", { decision: "block", reason: "never" })]);
  assert.equal(out.decision, "block");
  assert.equal(out.reason, "r");
  assert.equal(out.systemMessage, "line a\nline b");
  assert.deepEqual(ran, ["a", "b"], "c never ran");
});

test("stop-end-after-block: an after step runs behind a block, cannot block, drops its message and keeps its minLeftMs", async () => {
  const ran = [];
  const ctx = { input: { session_id: "x" }, cwd: "/", env: {}, deadline: Date.now() + 5000 };
  const blocker = { name: "blocker", run: async () => ({ decision: "block", reason: "stop here", systemMessage: "blocked" }) };
  const after = (name, r, extra = {}) => ({ name, after: true, run: async () => (ran.push(name), r), ...extra });
  let out = await runStopSteps(ctx, [blocker, after("draft", { decision: "block", reason: "no", systemMessage: "after says hi" })]);
  assert.deepEqual(out, { decision: "block", reason: "stop here", systemMessage: "blocked" }, "the after step changed nothing");
  assert.deepEqual(ran, ["draft"], "it ran behind the block");
  // with no block: it still cannot add a line or a block
  ran.length = 0;
  out = await runStopSteps(ctx, [{ name: "quiet", run: async () => null }, after("draft", { systemMessage: "dropped" })]);
  assert.deepEqual(out, {});
  assert.deepEqual(ran, ["draft"]);
  // a throwing after step breaks nothing, and the steps flagged after never run in the chain's own pass
  out = await runStopSteps(ctx, [{ name: "say", run: async () => ({ systemMessage: "kept" }) }, { name: "boom", after: true, run: async () => { throw new Error("x"); } }]);
  assert.deepEqual(out, { systemMessage: "kept" });
  // minLeftMs applies to an after step too
  ran.length = 0;
  out = await runStopSteps({ ...ctx, deadline: Date.now() + 300 }, [blocker, after("draft", null, { minLeftMs: 600 })]);
  assert.equal(out.decision, "block");
  assert.deepEqual(ran, [], "less than 600 ms left: skipped");
});

test("stop-steps: a step with minLeftMs is skipped when less remains, and the deadline counts from the process start only in the hook process", async () => {
  const ran = [];
  const ctx = { input: { session_id: "x" }, cwd: "/", env: {} };
  const step = (name, minLeftMs) => ({ name, minLeftMs, run: async () => (ran.push(name), null) });
  await runStopSteps({ ...ctx, deadline: Date.now() + 700 }, [step("needs800", 800), step("needs600", 600), step("free", 0)]);
  assert.deepEqual(ran, ["needs600", "free"]);
  const now = Date.now();
  assert.ok(Math.abs(stopDeadline({}) - (now + STOP_DEADLINE_MS)) < 100, "an in-process caller counts from the call");
  assert.equal(stopDeadline({ fromProcessStart: true }), performance.timeOrigin + STOP_DEADLINE_MS);
  assert.equal(STOP_DEADLINE_MS, 4200);
  // the caller's ctx is not changed
  const given = { ...ctx };
  await runStopSteps(given, []);
  assert.deepEqual(Object.keys(given).sort(), Object.keys(ctx).sort());
});

test("stop-steps: every step of a Stop shares one tree fingerprint (ctx.treeOf)", async () => {
  const seen = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stop-memo-"));
  try {
    const grab = (name) => ({ name, run: async (ctx) => { seen.push(ctx.treeOf); return null; } });
    await runStopSteps({ input: { session_id: "x" }, cwd: dir, env: { HOME: dir } }, [grab("a"), grab("b")]);
    assert.equal(typeof seen[0], "function");
    assert.equal(seen[0], seen[1], "one memo for the Stop");
    // a second Stop gets its own
    await runStopSteps({ input: { session_id: "x" }, cwd: dir, env: { HOME: dir } }, [grab("c")]);
    assert.notEqual(seen[2], seen[0]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("legacy-runs-step-pack-steps: an older `ad` entry never counts as running a pack step", () => {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "legacy-pack-")));
  try {
    const cmd = (c) => ({ hooks: [{ type: "command", command: c }] });
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify({ hooks: { UserPromptSubmit: [cmd("ad hook user-prompt-extract"), cmd("ad query-retrieve")], SessionStart: [cmd("ad session-start")] } }));
    const env = fakeAdEnv(home, { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude") });
    const opts = { host: "claude", env, home, cwd: home };
    // the control: a memory step an older entry does run
    assert.equal(legacyRunsStep("user-prompt-extract", opts), true);
    assert.equal(legacyRunsStep("session-start", opts), true);
    // pack steps have no legacy name (LEGACY_STEPS): never
    for (const step of ["plan-guard", "plan-stop", "handoff-draft", "handoff-end", "skill-log", "skill-log-prompt", "map-brief", "evolve-stop", "pack-session-start"]) assert.equal(legacyRunsStep(step, opts), false, step);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("dispatch: an event name that is a property of every object is no event", async () => {
  for (const event of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
    for (const plugin of [false, true]) {
      const r = await dispatchHook(event, JSON.stringify({ session_id: "s", cwd: os.tmpdir() }), { plugin });
      assert.equal(r.text, "{}", `${event} plugin=${plugin}`);
    }
  }
});

test("stop-steps: a tree that came back null is not memoized; a real one is", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stop-memo-null-"));
  try {
    const got = [];
    const grab = { name: "grab", run: async (ctx) => { got.push(await ctx.treeOf(dir, { env: { HOME: dir } }), await ctx.treeOf(dir, { env: { HOME: dir } })); return null; } };
    await runStopSteps({ input: { session_id: "x" }, cwd: dir, env: { HOME: dir } }, [grab]);
    assert.deepEqual(got, [null, null], "not a git folder: null both times (asked twice, kept neither)");
    const repo = path.join(dir, "repo");
    fs.mkdirSync(repo);
    const { spawnSync } = await import("node:child_process");
    spawnSync("git", ["init", "-q"], { cwd: repo });
    fs.writeFileSync(path.join(repo, "a.js"), "export {};\n");
    const trees = [];
    await runStopSteps({ input: { session_id: "x" }, cwd: repo, env: { HOME: dir } }, [{ name: "t", run: async (ctx) => { trees.push(await ctx.treeOf(repo, { env: { HOME: dir } }), await ctx.treeOf(repo, { env: { HOME: dir } })); return null; } }]);
    if (trees[0]) assert.equal(trees[0], trees[1]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("verify-stop: when the shared deadline leaves too little, it skips cleanly and remembers nothing", async () => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "verify-shared-")));
  try {
    const env = { ...process.env, HOME: dir, USERPROFILE: dir, AD_ROOT: path.join(dir, ".agent-daemon") };
    const project = path.join(dir, "p");
    fs.mkdirSync(path.join(project, ".git"), { recursive: true });
    const r = await stopStep({ input: { session_id: "s", cwd: project, last_assistant_message: "Done, all tests pass." }, cwd: project, env, deadline: Date.now() + 20 });
    assert.equal(r, null);
    assert.equal(fs.existsSync(path.join(dir, ".agent-daemon", "verify")), false, "no too-big record was written");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
