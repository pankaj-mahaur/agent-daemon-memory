// F1a: the rendered workflow scripts run against a fake host (agent() and parallel()):
// every agent carries agentType, the generated tier table is the only source of models
// (no role above a Sonnet session by default, FD45), caps are constants that args can only
// lower, and the spawns stay within each preset's cap (02 §1.3).

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";

const SRC = loadSources();
const TREE = renderClaude(SRC);
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const RANK = { haiku: 0, sonnet: 1, opus: 2, fable: 3 };

/** Run a rendered script with a fake host; `reply(prompt, opts, n)` answers each agent. */
async function run(name, args, reply = () => "ok\nCONFIRMED-BLOCKING: 1\nCONTINUE") {
  const body = TREE[`workflows/${name}.js`].replace(/^export const meta = .*\n/, "");
  const calls = [];
  const agent = async (prompt, opts) => {
    calls.push({ prompt, opts });
    return reply(prompt, opts, calls.length);
  };
  const parallel = async (fns) => Promise.all(fns.map((f) => f()));
  let result;
  let error;
  try {
    result = await new AsyncFunction("args", "agent", "parallel", body)(args, agent, parallel);
  } catch (e) {
    error = e;
  }
  return { calls, result, error };
}

const ROOT = "/tmp/repo/.claude/worktrees/flows-r00001";
const BASE_SHA = "a".repeat(40);
const base = (extra = {}) => ({ runId: "r00001", pointerCheck: '"/plugin/scripts/flows-pointer-check"', root: ROOT, meta: `${ROOT}/.flows-meta`, base: BASE_SHA, session: "sonnet", profile: "default", checks: ["npm test"], ...extra });
const ARGS = {
  "build-run": base({ plan: "the plan" }),
  "iterate-run": base({ task: "make it pass" }),
  "critique-run": base({}),
  "fix-run": base({ task: "the bug" }),
  "project-run": base({ goal: "the goal", questions: ["q1", "q2", "q3"] }),
  "parallel-run": base({ plan: "the plan", parts: [1, 2, 3, 4, 5, 6].map((i) => ({ id: `p${i}`, root: `${ROOT}-p${i}`, wave: i <= 3 ? 1 : 2, files: [`f${i}`] })) }),
};

test("each script stays within its preset's cap, even when every round finds blocking issues", async () => {
  for (const [name, args] of Object.entries(ARGS)) {
    const preset = name.replace(/-run$/, "");
    const { calls, error, result } = await run(name, args);
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.ok(calls.length <= SRC.tiers.presets[preset].perRun, `${name}: ${calls.length} spawns`);
    assert.equal(result.spawned, calls.length);
    for (const c of calls) {
      assert.match(c.opts.agentType, /^flow:[a-z-]+$/, `${name}: agentType`);
      assert.ok(c.prompt.includes(`Run root: ${ROOT}`), `${name}: the brief carries the root`);
    }
  }
});

test("iterate-run reaches its last round and never exceeds 6 agents per round", async () => {
  // Checks pass the bar every round, but the evaluator never says STOP: the widest run.
  const { calls, result } = await run("iterate-run", ARGS["iterate-run"], () => "CONFIRMED-BLOCKING: 0\nCONTINUE");
  assert.equal(result.rounds, 5);
  assert.equal(result.verdict, "CONTINUE");
  assert.equal(calls.length, 31, "the baseline tester plus 5 rounds of 6: build, test, verification read, review, validate, evaluate");
  const perRound = {};
  for (const c of calls) {
    const m = /-(\d+)$/.exec(c.opts.label);
    if (m) perRound[m[1]] = (perRound[m[1]] ?? 0) + 1;
  }
  for (const n of Object.values(perRound)) assert.ok(n <= 6);
});

test("models come only from the tier table: none above a Sonnet or Haiku session by default", async () => {
  for (const session of ["haiku", "sonnet", "opus", "unknown", "opusplan"]) {
    for (const [name, args] of Object.entries(ARGS)) {
      const { calls } = await run(name, { ...args, session });
      for (const c of calls) {
        if (!c.opts.model) continue;
        // opusplan's planner runs on Opus: the user's own choice for planning, not an upgrade (02 §1.1).
        if (session === "opusplan" && c.opts.agentType === "flow:planner" && c.opts.model === "opus") continue;
        assert.equal(c.opts.model, "haiku", `${name}/${session}: ${c.opts.agentType} got ${c.opts.model}`);
        if (session in RANK) assert.ok(RANK[c.opts.model] < RANK[session], `${name}/${session}: ${c.opts.model} not below the session`);
      }
    }
  }
});

test("quality upgrades deep roles to opus below Opus, and nothing on Opus or Fable", async () => {
  const sonnet = await run("build-run", { ...ARGS["build-run"], profile: "quality" });
  assert.ok(sonnet.calls.some((c) => c.opts.agentType === "flow:reviewer" && c.opts.model === "opus"));
  for (const session of ["opus", "fable"]) {
    const { calls } = await run("build-run", { ...ARGS["build-run"], profile: "quality", session });
    for (const c of calls) assert.ok(!c.opts.model || c.opts.model === "haiku", `${session}: ${c.opts.model}`);
  }
});

test("args can lower caps but never raise them; a forged profile or session falls back", async () => {
  const raised = await run("build-run", { ...ARGS["build-run"], caps: { perRun: 99, rounds: 9, wave: 20 } });
  assert.deepEqual(raised.result.caps, { wave: 3, perRun: 14, rounds: 2, perRound: null });
  const lowered = await run("build-run", { ...ARGS["build-run"], caps: { perRun: 3, wave: 2 } });
  assert.match(lowered.error?.message ?? "", /agent cap for this run \(3\)/);
  const forged = await run("build-run", { ...ARGS["build-run"], profile: "turbo", session: "opus-9" });
  assert.equal(forged.result.profile, "default");
  assert.equal(forged.result.family, "unknown");
  for (const c of forged.calls) assert.ok(!c.opts.model || c.opts.model === "haiku");
});

test("parallel-run builds parts in waves of at most 3 and refuses more than 6 parts", async () => {
  let inFlight = 0;
  let peak = 0;
  const reply = async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setImmediate(r));
    inFlight--;
    return "CONFIRMED-BLOCKING: 0";
  };
  const ok = await run("parallel-run", ARGS["parallel-run"], reply);
  assert.equal(ok.error, undefined);
  assert.ok(peak <= 3, `peak ${peak}`);
  const seven = await run("parallel-run", { ...ARGS["parallel-run"], parts: [...ARGS["parallel-run"].parts, { id: "p7", root: `${ROOT}-p7` }] });
  assert.match(seven.error?.message ?? "", /at most 6 parts/);
});

test("a script refuses without a run id, root or meta folder", async () => {
  for (const drop of ["runId", "root", "meta", "pointerCheck"]) {
    const args = { ...ARGS["build-run"] };
    delete args[drop];
    const { error, calls } = await run("build-run", args);
    assert.ok(error, drop);
    assert.equal(calls.length, 0);
  }
  const rel = await run("build-run", { ...ARGS["build-run"], root: "relative/path" });
  assert.match(rel.error?.message ?? "", /no run root/);
});

// ---------------------------------------------------------------- F1b run mechanics

import { snapshotLines } from "../src/flows/templates.mjs";
import { screenBash } from "../src/flows/bash-screen.mjs";

test("F1b clamps: a missing or forged base, too many relaunches, a quoted path are refused", async () => {
  for (const [extra, re] of [[{ base: undefined }, /no base snapshot/], [{ base: "HEAD" }, /no base snapshot/], [{ base: "a".repeat(39) }, /no base snapshot/], [{ relaunch: 4 }, /relaunch limit/], [{ relaunch: -1 }, /relaunch limit/], [{ relaunch: "1" }, /relaunch limit/], [{ root: '/tmp/a"b' }, /quotes/]]) {
    for (const name of Object.keys(ARGS)) {
      const { error, calls } = await run(name, { ...ARGS[name], ...extra });
      assert.match(error?.message ?? "", re, `${name} ${JSON.stringify(extra)}`);
      assert.equal(calls.length, 0, "refused before any spawn");
    }
  }
  const ok = await run("iterate-run", { ...ARGS["iterate-run"], relaunch: 3 });
  assert.equal(ok.error, undefined);
  assert.equal(ok.result.relaunch, 3);
});

test("F1b briefs: every brief carries the anchor rule; the first runs the pointer check", async () => {
  for (const name of Object.keys(ARGS)) {
    const { calls } = await run(name, ARGS[name]);
    for (const c of calls) assert.match(c.prompt, /Git lines: git -C "<root>"/, name);
    assert.match(calls[0].prompt, /"\/plugin\/scripts\/flows-pointer-check" --run r00001 --root "/, name);
  }
});

test("F1b canary: each round's first agent writes it; a reply without the guard's nonce stops the run", async () => {
  const canary = "/tmp/.flows-canary-r00001-abc";
  const withNonce = () => "denied guard-nonce:0123456789abcdef01\nCONFIRMED-BLOCKING: 1\nCONTINUE";
  const good = await run("iterate-run", { ...ARGS["iterate-run"], canary }, withNonce);
  assert.equal(good.error, undefined);
  const carriers = good.calls.filter((c) => c.prompt.includes(canary));
  assert.equal(carriers.length, good.result.rounds + 0, "once per round (round 1's carrier is the baseline)");
  const bad = await run("iterate-run", { ...ARGS["iterate-run"], canary }, () => "I wrote the file.");
  assert.match(bad.error?.message ?? "", /did not answer the canary/);
  assert.equal(bad.calls.length, 1, "stops at the first agent");
});

test("F1b canary: it goes to the round's first agent that can Write or run Bash, never a read-only role", async () => {
  const canary = "/tmp/.flows-canary-r00001-abc";
  const capable = new Set(["implementer", "implementer-skills", "integrator", "tester"]);
  const withNonce = () => "denied guard-nonce:0123456789abcdef01\nCONFIRMED-BLOCKING: 1\nCONTINUE";
  // Rounds 2+ of build-run and project-run start with a reviewer and hold no writer: no canary there.
  for (const [name, want] of [["build-run", ["implement"]], ["project-run", ["precondition"]]]) {
    const { calls, error } = await run(name, { ...ARGS[name], canary }, withNonce);
    assert.equal(error, undefined, name);
    const carriers = calls.filter((c) => c.prompt.includes(canary));
    assert.deepEqual(carriers.map((c) => c.opts.label), want, name);
    for (const c of carriers) assert.ok(capable.has(c.opts.agentType.split(":").pop()), `${name}: ${c.opts.agentType} has no Write or Bash`);
  }
});

test("F1b snapshots: the scripts' lines equal templates.mjs's, pass the guard, and SHAs come back", async () => {
  const sha = (n) => String(n).repeat(40).slice(0, 40);
  const { calls, result } = await run("iterate-run", ARGS["iterate-run"], (prompt, opts) => {
    const m = /SNAPSHOT (end-\d+): <SHA>/.exec(prompt);
    return `${m ? `SNAPSHOT ${m[1]}: ${sha(m[1].slice(4))}\n` : ""}CONFIRMED-BLOCKING: 0\nSTOP`;
  });
  const baseCall = calls.find((c) => c.opts.label === "baseline");
  const want = snapshotLines({ root: ROOT, meta: `${ROOT}/.flows-meta`, runId: "r00001", name: "end-0", parent: BASE_SHA }).lines;
  for (const l of want) assert.ok(baseCall.prompt.includes(l), `missing: ${l}`);
  assert.equal(result.snapshots["end-0"], sha(0));
  assert.equal(result.snapshots["end-1"], sha(1));
  const verify = calls.find((c) => c.opts.label === "verify-1");
  assert.match(verify.prompt, new RegExp(`diff --binary .* ${sha(0)} <SHA> > "${ROOT}/\\.flows-meta/run\\.diff"`));
  const ctx = { writeRoots: [ROOT], readRoots: [], meta: `${ROOT}/.flows-meta`, tmp: null, protect: ["/tmp/repo"], home: "/home/u", platform: "linux", runId: "r00001", real: (p) => p, toolchain: [] };
  const filled = snapshotLines({ root: ROOT, meta: `${ROOT}/.flows-meta`, runId: "r00001", name: "end-1", parent: BASE_SHA }).fill("b".repeat(40), "c".repeat(40));
  for (const l of filled) assert.equal(screenBash(l, ctx), null, l);
  const b = await run("build-run", ARGS["build-run"]);
  assert.match(b.calls[0].prompt, /Before any edit:[\s\S]*end-0/);
});

// ---- S-FB (12 v16.4): the skill text and the script agree on the args; headless; direct calls

const skillOf = (name) => TREE[`skills/${name.replace(/-run$/, "")}/SKILL.md`];
const listedKeys = (name) => {
  const m = /```flows-args\n([^\n]+)\n```/.exec(skillOf(name));
  assert.ok(m, `${name}: the skill lists its args in one flows-args block`);
  return m[1].split(",").map((k) => k.trim());
};

test("S-FB: the preset skill lists exactly the keys its script reads, and the script runs with only those", async () => {
  for (const [name, args] of Object.entries(ARGS)) {
    const script = TREE[`workflows/${name}.js`];
    const listed = listedKeys(name);
    // the keys the script reads: its own `A.<key>` and the shared prelude's
    const reads = [...new Set([...(SRC.prelude + script).matchAll(/(?<![\w$.])A\.([A-Za-z_]\w*)/g)].map((m) => m[1]))].sort();
    assert.deepEqual(listed, reads, `${name}: the block is the script's reads`);
    for (const k of ["runId", "pointerCheck", "root", "meta", "base"]) assert.ok(listed.includes(k), `${name}: ${k}`);
    assert.ok(!/the run's roots/.test(skillOf(name)), `${name}: no vague "roots"`);
    for (const k of listed) assert.match(skillOf(name), new RegExp(`- \`${k}\`: `), `${name}: ${k} is explained`);
    // the test's own valid args use only listed keys, and a call built from the listed keys alone runs
    for (const k of Object.keys(args)) assert.ok(listed.includes(k), `${name}: the test passes ${k}, which the skill does not list`);
    const only = Object.fromEntries(Object.entries(args).filter(([k]) => listed.includes(k)));
    const { error } = await run(name, only);
    assert.equal(error, undefined, `${name}: ${error?.message}`);
  }
});

test("S-FB: the old `roots` shape fails loudly, naming the missing step, and no agent runs", async () => {
  for (const [name, args] of Object.entries(ARGS)) {
    const { roots: _r, root: _a, meta: _b, base: _c, ...rest } = { ...args, roots: { user: "/tmp/repo" } };
    const { error, calls } = await run(name, rest);
    assert.match(error?.message ?? "", /no run root \(args\.root\).*snapshot and workspace step/, name);
    assert.equal(calls.length, 0, `${name}: nothing was started`);
    const noBase = await run(name, { ...args, base: undefined });
    assert.match(noBase.error?.message ?? "", /no base snapshot \(args\.base\)/, name);
  }
});

test("S-FB: every preset makes its own setup, headless too: the exact commands, no yes, and no workflow without them", () => {
  for (const name of Object.keys(ARGS)) {
    const t = skillOf(name);
    const preset = name.replace(/-run$/, "");
    assert.ok(t.includes(`state init --project "\${CLAUDE_PROJECT_DIR}" --session "\${CLAUDE_SESSION_ID}" --preset ${preset}\``), name);
    for (const verb of ["base --run <run-id> --sha <BASE>", "pointer --run <run-id>", "canary --run <run-id>", "end --run <run-id>"]) assert.ok(t.includes(`flows.mjs" state ${verb}`), `${name}: ${verb}`);
    assert.match(t, /Make the setup yourself, without asking/, name);
    assert.match(t, /never start the workflow without `root`, `meta` and `base`/, name);
    assert.match(t, /Ask nothing and wait for nothing, in a headless run too/, name);
    assert.doesNotMatch(t, /needs the user's yes|which approval is missing/, name);
    assert.match(t, /never with Skill/, name);
  }
});

test("S-FB: each workflow's description says it is a workflow started by its preset and not to be called directly", () => {
  for (const name of Object.keys(ARGS)) {
    const preset = name.replace(/-run$/, "");
    const d = new RegExp(`^export const meta = \\{ name: '${name}', description: '([^']*)' \\}`, "m").exec(TREE[`workflows/${name}.js`])?.[1] ?? "";
    assert.ok(d.startsWith(`Workflow, started by /flow:${preset}`), `${name}: ${d}`);
    assert.match(d, /Do not call it directly\.$/, name);
    assert.ok(d.length <= 200, `${name}: ${d.length} chars`);
  }
});
