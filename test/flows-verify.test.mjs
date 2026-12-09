// M4: verify x flows. The tester and the validator hold the memory server's three verify tools (and
// nothing else of the memory package), a run's test step calls verify_run in the run's worktree, its
// verdict and trust flags go into the review input, and a verdict that is not `pass` is never reported as
// one. Without the memory server flows says verification was not run. A read-only or plan-only work mode
// runs nothing. Every run test has a temp HOME and a linked-worktree fixture; the real verify engine
// answers through the same functions the MCP tools call, so the fake host only stands in for the model.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadSources, parseFrontmatter } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { validateTree } from "../src/flows/validate.mjs";
import { ROLES, VERIFY_ROLES, VERIFY_TOOLS, verifyToolNames } from "../src/flows/catalog.mjs";
import { PRODUCT } from "../src/product.mjs";
import { TOOLS } from "../src/mcp/tools.mjs";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { lastRunPath } from "../src/verify/status.mjs";
import { writeMode } from "../src/hooks/work-mode.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { cleanup, git, tempHomeEnv, tmpDir } from "../testkit/verify-fixtures.mjs";

after(cleanup);

const SRC = loadSources();
const TREE = renderClaude(SRC);
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const roleFront = (name) => parseFrontmatter(TREE[`agents/${name}.md`], name).front;
const roleBody = (name) => TREE[`agents/${name}.md`].replace(/^---\n[\s\S]*?\n---\n/, "");
const toolsOf = (name) => String(roleFront(name).tools).split(",").map((t) => t.trim()).filter(Boolean);
const NAMES = verifyToolNames();

/* ---------------------------------------------------------------- static: tool lists and the carve-out */

test("the verify tool names are the memory server's real tools, under both MCP prefixes", () => {
  assert.deepEqual([...VERIFY_TOOLS], ["verify_run", "verify_trust", "verify_status"]);
  const real = new Set(TOOLS.map((t) => t.name));
  for (const t of VERIFY_TOOLS) assert.ok(real.has(t), `${t} is a tool of the memory server`);
  // The plugin route and the installer route, as the plugin's own recall skill spells them.
  assert.deepEqual(NAMES, [
    `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__verify_run`, `mcp__${PRODUCT.mcpServerKey}__verify_run`,
    `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__verify_trust`, `mcp__${PRODUCT.mcpServerKey}__verify_trust`,
    `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__verify_status`, `mcp__${PRODUCT.mcpServerKey}__verify_status`,
  ]);
  assert.match(NAMES[0], /^mcp__plugin_agent-daemon-memory_agent-daemon-memory__verify_run$/);
});

test("tool lists: the tester and the validator list the three verify tools; no other role has an MCP tool", () => {
  for (const role of ROLES) {
    const tools = toolsOf(role);
    const mcp = tools.filter((t) => t.startsWith("mcp__"));
    if (VERIFY_ROLES.includes(role)) {
      assert.deepEqual([...mcp].sort(), [...NAMES].sort(), `${role}: exactly the three verify tools, both prefixes`);
    } else {
      assert.deepEqual(mcp, [], `${role}: no MCP tool`);
    }
  }
  assert.deepEqual([...VERIFY_ROLES], ["tester", "validator"]);
  // The rest of each list is what the role had before: the validator stays shell-less and edit-less.
  assert.deepEqual(toolsOf("tester").filter((t) => !t.startsWith("mcp__")), ["Read", "Grep", "Glob", "Bash"]);
  assert.deepEqual(toolsOf("validator").filter((t) => !t.startsWith("mcp__")), ["Read", "Grep", "Glob"]);
  // The source files say the same as the rendered ones (the lists are not built in code).
  for (const r of SRC.roles) assert.equal(String(r.front.tools.join(", ")), String(roleFront(r.front.name).tools));
});

/** The backticked snake_case words in a text: tool names. */
const toolWords = (text) => [...new Set([...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]))].sort();

test("carve-out: the 'never run memory commands' rule stays, and only the three verify tools are excepted from it", () => {
  for (const role of ["tester", "validator"]) {
    assert.deepEqual(toolWords(roleBody(role)), [...VERIFY_TOOLS].sort(), `${role}: names exactly the three tools`);
    assert.match(roleBody(role), /the one exception to "commands for `agent-daemon-memory` and `ad` are never yours to run"/);
  }
  // The shell rule itself is unchanged, and the roles that have it carry no exception.
  assert.match(roleBody("tester"), /Commands for `agent-daemon-memory` and `ad` are never yours to run\./);
  for (const role of ROLES.filter((r) => !VERIFY_ROLES.includes(r))) {
    const body = roleBody(role);
    assert.deepEqual(toolWords(body), [], `${role}: names no tool`);
    assert.doesNotMatch(body, /verify_|exception to|VERIFY-RUN/, `${role}: no carve-out`);
  }
  assert.match(roleBody("implementer"), /Commands for `agent-daemon-memory` and `ad` are never yours to run\.$/m);
  // The rule never grants the package's commands, `ad`, or the memory tools (search, save, ...).
  for (const role of VERIFY_ROLES) assert.doesNotMatch(roleBody(role), /memory_(search|get|save|record|mode)|allow-once|\bad (run|loop|sp|tc)\b/);
});

test("validateTree refuses a role list that widens the carve-out, drops it, or gives another role a verify tool", () => {
  const rules = (tree) => validateTree(tree).filter((f) => /verify-tools|mcp-tools|read-only/.test(f.rule)).map((f) => `${f.file}:${f.rule}`);
  assert.deepEqual(rules(TREE), []);
  const withTools = (role, add, drop = []) => {
    const t = toolsOf(role).filter((x) => !drop.includes(x));
    return { ...TREE, [`agents/${role}.md`]: TREE[`agents/${role}.md`].replace(/^tools: .*$/m, `tools: ${[...t, ...add].join(", ")}`) };
  };
  assert.deepEqual(rules(withTools("tester", ["mcp__agent-daemon-memory__memory_search"])), ["agents/tester.md:mcp-tools"]);
  assert.deepEqual(rules(withTools("validator", ["mcp__agent-daemon-memory__memory_search"])), ["agents/validator.md:mcp-tools", "agents/validator.md:read-only"]);
  assert.deepEqual(rules(withTools("reviewer", [NAMES[0]])), ["agents/reviewer.md:mcp-tools", "agents/reviewer.md:read-only"]);
  assert.deepEqual(rules(withTools("implementer", [NAMES[1]])), ["agents/implementer.md:mcp-tools"]);
  assert.deepEqual(rules(withTools("tester", [], [NAMES[2]])), ["agents/tester.md:verify-tools"]);
  assert.deepEqual(rules(withTools("validator", ["Bash"])), ["agents/validator.md:read-only"]);
});

test("prove is the typed alias of verify-change with no router of its own; next lists it", () => {
  const prove = TREE["skills/prove/SKILL.md"];
  assert.match(prove, /disable-model-invocation: true/);
  assert.match(prove, /`verify-change`/);
  assert.match(prove, /agent-daemon-memory:verify-change/);
  assert.match(prove, /verification was not run/);
  assert.match(prove, /Only the verdict `pass` is a pass/);
  assert.doesNotMatch(prove, /verify\.mjs|CLAUDE_PLUGIN_ROOT|Bash\(/, "no engine path and no shell entry of its own");
  assert.doesNotMatch(prove, /^allowed-tools:/m);
  const next = TREE["skills/next/SKILL.md"];
  assert.match(next, /`\/flow:prove`/);
  assert.doesNotMatch(next, /^disable-model-invocation/m, "next stays the one self-triggering skill");
  // The four presets that verify say so, and what a verdict other than pass means.
  for (const p of ["build", "iterate", "fix", "parallel"]) {
    const t = TREE[`skills/${p}/SKILL.md`];
    assert.match(t, /### Verification evidence/, p);
    assert.match(t, /Only the verdict `pass` is a pass/, p);
    assert.match(t, /verification was not run/, p);
    assert.match(t, /`not-run`/, p);
    assert.match(t, /verify_status/, p);
  }
});

/* ---------------------------------------------------------------- the workflows, with the real engine behind the fake tester */

/** A project repo (plain `node test.js`) with a linked worktree holding the run's change. */
function runRepo(testBody, { withTrustChange = false, files = {} } = {}) {
  const { env } = tempHomeEnv();
  delete env.AD_VERIFY_MODE;
  delete env.CLAUDE_PROJECT_DIR;
  const project = path.join(tmpDir("ad-flows-vx-"), "proj");
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, "package.json"), JSON.stringify({ name: "p", private: true, scripts: { test: "node test.js" } }));
  fs.writeFileSync(path.join(project, "test.js"), testBody);
  fs.writeFileSync(path.join(project, "index.js"), "module.exports = 1;\n");
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(project, f), body);
  git(project, ["init", "-q"]);
  git(project, ["add", "-A"]);
  git(project, ["commit", "-q", "-m", "base"]);
  const base = git(project, ["rev-parse", "HEAD"]).trim();
  const root = path.join(tmpDir("ad-flows-vxwt-"), "flows-r00001");
  git(project, ["worktree", "add", "-q", "-b", "flows-r00001", root, "HEAD"]);
  const wt = fs.realpathSync.native(root);
  fs.appendFileSync(path.join(wt, "index.js"), "// the run's change\n");
  if (withTrustChange) fs.appendFileSync(path.join(wt, "test.js"), "// a test line the run touched\n");
  return { env, project: fs.realpathSync.native(project), wt, base, meta: tmpDir("ad-flows-vxmeta-") };
}
const TAP = "console.log('TAP version 13');console.log('ok 1 - a');console.log('ok 2 - b');console.log('1..2');\n";
const PLAIN = "require('./index.js'); console.log('all good');\n";

const baseArgs = (r, extra = {}) => ({ runId: "r00001", pointerCheck: '"/plugin/scripts/flows-pointer-check"', root: r.wt, meta: r.meta, base: r.base, session: "sonnet", profile: "default", checks: ["npm test"], ...extra });
const ARGS = {
  "build-run": (r) => baseArgs(r, { plan: "the plan" }),
  "iterate-run": (r) => baseArgs(r, { task: "make it pass" }),
  "fix-run": (r) => baseArgs(r, { task: "the bug" }),
  "parallel-run": (r) => baseArgs(r, { plan: "the plan", parts: [1, 2, 3].map((i) => ({ id: `p${i}`, root: `${r.wt}-p${i}`, wave: 1, files: [`f${i}`] })) }),
};
const PRESETS = Object.keys(ARGS);

/** Run a rendered workflow script on a fake host: `tester(prompt, call)` answers the tester, `other` the rest. */
async function runFlow(name, args, { tester, other }) {
  const body = TREE[`workflows/${name}.js`].replace(/^export const meta = .*\n/, "");
  const calls = [];
  const agent = async (prompt, opts) => {
    calls.push({ prompt, opts });
    if (opts.agentType === "flow:tester") return tester(prompt, opts);
    return other(prompt, opts);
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
// Reviewers find nothing blocking; the fix and iterate scripts need their own answer words.
const other = (prompt, opts) => {
  if (opts.agentType === "flow:evaluator") return "CONTINUE";
  if (opts.agentType === "flow:implementer") return /Reproduce this bug/.test(prompt) ? "REPRODUCED: yes" : "FIXED: yes";
  if (opts.agentType === "flow:planner") return "ROOT-CAUSE: the loop in index.js drops the last element of the list";
  return "no findings\nCONFIRMED-BLOCKING: 0";
};

/** The snapshot lines a tester ends its report with, as its brief asks (the scripts read them back). */
const snaps = (prompt) => [...prompt.matchAll(/end your report with the line SNAPSHOT (\S+): <SHA>/g)].map((m) => `SNAPSHOT ${m[1]}: ${"b".repeat(40)}`);
/** A tester reply: the body, then its snapshot lines. */
const reply = (prompt, ...lines) => [...lines, ...snaps(prompt)].join("\n");

/**
 * A tester that follows its brief: when the brief asks for verification it calls the same functions the MCP
 * tools call (verify_run, then verify_trust) with the arguments in the brief, and reports their words.
 */
function faithfulTester(r, { env = r.env, hasTools = true } = {}) {
  const seen = [];
  const fn = async (prompt) => {
    const lines = ["checks ran: npm test, exit 0", "PROVED: yes"];
    const done = (...more) => reply(prompt, ...more);
    const run = /call verify_run with (\{[^}]*\}), then verify_trust with (\{[^}]*\})/.exec(prompt);
    if (!run) return done(...lines);
    if (!hasTools) return done(...lines, "VERIFY-RUN: unavailable", "I have no verify tools; the checks ran as plain commands.");
    const runArgs = JSON.parse(run[1]);
    const trustArgs = JSON.parse(run[2]);
    const ran = await verifyRunTool(runArgs, { projectDir: r.project, env });
    const trust = await verifyTrustTool(trustArgs, { projectDir: r.project, env });
    seen.push({ runArgs, trustArgs, ran, trust });
    const verdict = /^verdict: (\S+)/m.exec(ran)?.[1] ?? "refused";
    const flags = /(\d+) trust flag/.exec(trust)?.[0] ?? "none";
    return done(...lines, `VERIFY-RUN: ${verdict}`, `VERIFY-TRUST: ${flags}`);
  };
  fn.seen = seen;
  return fn;
}
// Windows paths travel with forward slashes in a brief (the scripts write them so).
const fwd = (p) => p.replace(/\\/g, "/");
const reviewInputs = (calls) => calls.filter((c) => c.opts.agentType === "flow:reviewer").map((c) => c.prompt);

test("a pass: the tester's verify_run runs in the run's worktree on the agent budget, verify_trust diffs against the base snapshot, and both go into the review input", async () => {
  for (const name of PRESETS) {
    const r = runRepo(TAP, { withTrustChange: true });
    const tester = faithfulTester(r);
    const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester, other });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.ok(tester.seen.length >= 1, `${name}: the tester called the verify tools`);
    for (const s of tester.seen) {
      assert.deepEqual(s.runArgs, { cwd: fwd(r.wt), budget: "agent" }, `${name}: verify_run in the run's worktree, agent budget`);
      assert.deepEqual(s.trustArgs, { cwd: fwd(r.wt), base: r.base }, `${name}: verify_trust against the run's base snapshot`);
      assert.match(s.ran, /^verdict: pass$/m, name);
      assert.match(s.ran, /\(linked worktree\)/, `${name}: the engine saw a linked worktree`);
    }
    // The state landed under the worktree's own folder, not the project's.
    assert.ok(fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: the worktree has a run`);
    assert.ok(!fs.existsSync(lastRunPath(r.project, { env: r.env })), `${name}: the main folder has none`);
    assert.match(verifyStatusTool({ cwd: r.wt }, { projectDir: r.project, env: r.env }), /^Last verify run: PASS/);
    // The review input carries the verdict and the trust line.
    const inputs = reviewInputs(calls);
    assert.ok(inputs.length >= 1, `${name}: a reviewer ran`);
    for (const p of inputs) {
      assert.match(p, /Verification evidence/, name);
      assert.match(p, /- verify_run: pass$/m, name);
      assert.ok(p.includes(`base snapshot ${r.base}`), `${name}: the base is named`);
      assert.match(p, /- verify_trust: .+\. A skipped, weakened or deleted test is a finding to check\./, name);
    }
    assert.equal(result.verification.verdict, "pass", name);
    assert.equal(result.verification.passed, true, name);
    // The verify tester brief is the only one that carries the ask; the order is checks, verify, then the snapshot lines.
    const ask = calls.filter((c) => c.opts.agentType === "flow:tester" && c.prompt.includes("verify_run"));
    assert.ok(ask.length >= 1, name);
    for (const c of ask) assert.ok(c.prompt.indexOf("npm test") < c.prompt.indexOf("verify_run"), `${name}: after the checks`);
  }
});

test("verify_trust flags reach the review input: a test the run skipped, against the base snapshot", async () => {
  const r = runRepo(TAP, { files: { "a.test.js": "test('a', () => { expect(1).toBe(1); });\n" } });
  fs.writeFileSync(path.join(r.wt, "a.test.js"), "test.skip('a', () => { expect(1).toBe(1); });\n");
  const tester = faithfulTester(r);
  const { calls } = await runFlow("build-run", ARGS["build-run"](r), { tester, other });
  assert.match(tester.seen[0].trust, /skip-added/);
  const p = reviewInputs(calls)[0];
  assert.match(p, /- verify_trust: 1 trust flag/);
});

/** Every verdict that is not `pass`, from the real engine or the wire: never reported as a pass. */
const NOT_PASS = ["counts-unknown", "incomplete", "nothing", "no-tests", "fail", "not-run", "unavailable", "weird-word", "constructor", "PASSED"];

test("never a pass: counts-unknown from the real engine reaches the review input and the result as not a pass", async () => {
  for (const name of PRESETS) {
    const r = runRepo(PLAIN);
    const tester = faithfulTester(r);
    const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester, other });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.match(tester.seen[0].ran, /^verdict: counts-unknown /m, `${name}: the engine says counts unknown`);
    assert.equal(result.verification.verdict, "counts-unknown", name);
    assert.equal(result.verification.passed, false, name);
    for (const p of reviewInputs(calls)) {
      assert.match(p, /- verify_run: RAN, EXIT 0, COUNTS UNKNOWN\. This is not a pass: do not treat the change as verified\./, name);
      assert.doesNotMatch(p, /verify_run: pass/, name);
    }
  }
});

test("never a pass: every other word, a missing line, an odd word and a mixed report are not a pass", async () => {
  const reports = [
    ...NOT_PASS.map((w) => [w, `checks ran\nVERIFY-RUN: ${w}\nVERIFY-TRUST: none`]),
    ["no line at all", "checks ran, all green\nPROVED: yes"],
    ["a pass and then a counts-unknown", "VERIFY-RUN: pass\nVERIFY-TRUST: none\nVERIFY-RUN: counts-unknown"],
    ["counts-unknown and then a pass", "VERIFY-RUN: counts-unknown\nVERIFY-RUN: pass"],
    ["a quoted pass in prose", "the brief said VERIFY-RUN: pass but I could not call it"],
    ["an empty word", "VERIFY-RUN:\nVERIFY-TRUST: none"],
  ];
  for (const name of PRESETS) {
    for (const [label, report] of reports) {
      const r = runRepo(PLAIN);
      const tester = async (prompt) => reply(prompt, "PROVED: yes", ...(prompt.includes("verify_run") ? [report] : []));
      const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester, other });
      assert.equal(error, undefined, `${name}/${label}: ${error?.message}`);
      assert.equal(result.verification.passed, false, `${name}/${label}: not a pass`);
      assert.notEqual(result.verification.verdict, "pass", `${name}/${label}`);
      for (const p of reviewInputs(calls)) {
        assert.match(p, /This is not a pass: do not treat the change as verified\./, `${name}/${label}`);
        assert.doesNotMatch(p, /verify_run: pass/, `${name}/${label}`);
      }
    }
  }
  // and the positive control: only a bare pass line, every time, is one
  const r = runRepo(PLAIN);
  const ok = async (prompt) => reply(prompt, "PROVED: yes", ...(prompt.includes("verify_run") ? ["VERIFY-RUN: pass", "VERIFY-TRUST: none"] : []));
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester: ok, other });
  assert.equal(result.verification.passed, true);
  const twice = async (prompt) => reply(prompt, "PROVED: yes", ...(prompt.includes("verify_run") ? ["VERIFY-RUN: pass", "> VERIFY-RUN: pass"] : []));
  assert.equal((await runFlow("build-run", ARGS["build-run"](r), { tester: twice, other })).result.verification.passed, true);
});

test("a later failing round overrides an earlier pass: the result carries the last verification", async () => {
  const r = runRepo(TAP);
  let n = 0;
  const tester = async (prompt) => reply(prompt, ...(prompt.includes("verify_run") ? [`VERIFY-RUN: ${++n === 1 ? "pass" : "incomplete"}`, "VERIFY-TRUST: none"] : ["ok"]));
  // a blocking finding makes round 1 fix and verify again
  const blocking = (prompt, opts) => (opts.agentType === "flow:validator" ? "CONFIRMED-BLOCKING: 1" : "ok");
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester, other: blocking });
  assert.equal(n, 2);
  assert.equal(result.verification.verdict, "incomplete");
  assert.equal(result.verification.passed, false);
});

/* ---------------------------------------------------------------- fallback: no memory server */

test("fallback: without the memory server flows says verification was not run and never claims a pass", async () => {
  for (const name of PRESETS) {
    const r = runRepo(TAP);
    const tester = faithfulTester(r, { hasTools: false });
    const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester, other });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.equal(tester.seen.length, 0, `${name}: nothing was called`);
    assert.equal(result.verification.verdict, "unavailable", name);
    assert.equal(result.verification.passed, false, name);
    for (const p of reviewInputs(calls)) {
      assert.match(p, /- verify_run: NOT RUN \(the memory server's verify tools were not available; the checks ran as plain commands and carry no verify evidence\)\. This is not a pass/, name);
      assert.match(p, /- verify_trust: not reported\./, name);
    }
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: no verify state was written`);
  }
  // the roles tell the tester what to say when the tools are missing
  assert.match(roleBody("tester"), /VERIFY-RUN: unavailable/);
  assert.match(roleBody("tester"), /plain commands and carry no verify evidence/);
});

test("a cwd outside the repository family is refused by the engine and never reads as a pass", async () => {
  const r = runRepo(TAP);
  const other2 = runRepo(TAP);
  const tester = faithfulTester(r);
  const args = ARGS["build-run"](r);
  const { result } = await runFlow("build-run", { ...args, root: other2.wt }, { tester, other });
  assert.match(tester.seen[0].ran, /not|outside|refus|worktree/i);
  assert.doesNotMatch(tester.seen[0].ran, /^verdict: pass/m);
  assert.equal(result.verification.passed, false);
});

/* ---------------------------------------------------------------- work modes */

test("read-only and plan-only runs skip verify_run: the engine answers not-run, nothing runs or is written, and it is never a pass", async () => {
  for (const mode of [["read-only"], ["plan-only"], ["read-only", "nonstop"], ["plan-only", "guided"]]) {
    const r = runRepo(TAP);
    const session = `flows-${mode.join("_")}`;
    writeMode(session, mode, "user", { root: adRoot({ env: r.env }) });
    const env = { ...r.env, AD_SESSION_ID: session };
    const tester = faithfulTester(r, { env });
    const { calls, result } = await runFlow("build-run", ARGS["build-run"](r), { tester, other });
    const label = mode.join("+");
    assert.match(tester.seen[0].ran, /^verdict: not-run /m, label);
    assert.match(tester.seen[0].ran, /Ran nothing: work mode/, label);
    assert.equal(result.verification.verdict, "not-run", label);
    assert.equal(result.verification.passed, false, label);
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${label}: nothing ran, nothing written`);
    for (const p of reviewInputs(calls)) assert.match(p, /- verify_run: NOT RUN \(the work mode runs nothing\)\. This is not a pass/, label);
  }
  // the control: a session with no restricting mode runs
  const r = runRepo(TAP);
  writeMode("flows-open", [], "user", { root: adRoot({ env: r.env }) });
  const tester = faithfulTester(r, { env: { ...r.env, AD_SESSION_ID: "flows-open" } });
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester, other });
  assert.equal(result.verification.verdict, "pass");
});

test("the workflow ask never names a path outside the run, a budget but agent, or a shell route to the memory package", () => {
  for (const name of PRESETS) {
    const js = TREE[`workflows/${name}.js`];
    assert.match(js, /"budget": "agent"/, name);
    assert.doesNotMatch(js, /"budget": "full"|nonstop|verify\.mjs|CLAUDE_PLUGIN_ROOT/, name);
  }
});
