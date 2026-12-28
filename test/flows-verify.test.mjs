// M4: verify x flows. The tester holds verify_run and verify_trust, the validator verify_status only (and
// nothing else of the memory package). A run's test step calls verify_run in the run's worktree, and the
// verdict is the ENGINE's record of that worktree, read back by a read-only step after the tester: what the
// tester types is a claim, and a claim with no matching record, or for an older tree, is never a pass. A
// verdict that is not a clean pass stops a loop from finishing. Without the memory server flows says
// verification was not run. A read-only or plan-only work mode runs nothing. Every run test has a temp HOME
// and a linked-worktree fixture with a flows run record; the real verify engine answers through the same
// functions the MCP tools call, so the fake host only stands in for the model.
// Part 1 of 4 (the others: test/flows-verify-claims, -words and -gate): tool lists, the engine's record, a clean pass, loops that stop on a non-pass, fallbacks, work modes.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadSources, parseFrontmatter } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { validateTree } from "../src/flows/validate.mjs";
import { ROLES, VERIFY_ROLES, VERIFY_ROLE_TOOLS, VERIFY_TOOLS, verifyToolNames } from "../src/flows/catalog.mjs";
import { PRODUCT } from "../src/product.mjs";
import { TOOLS } from "../src/mcp/tools.mjs";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { lastRunPath, lastTrustPath } from "../src/verify/status.mjs";
import { treeOf } from "../src/verify/fingerprint.mjs";
import * as gate from "../src/verify/flows-gate.mjs";
import * as guard from "../src/flows/guard.mjs";
import { writeMode } from "../src/hooks/work-mode.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { cleanup } from "../testkit/verify-fixtures.mjs";
import { ARGS, AsyncFunction, PLAIN, PRESETS, RUN_ID, SRC, TAP, TAP_FAIL, TREE, fwd, gateCalls, gated, other, reviewInputs, runFlow, runRepo, snaps, snapshot, verified } from "../testkit/flows-verify-fixtures.mjs";

after(cleanup);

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

test("tool lists: the tester lists verify_run and verify_trust, the validator verify_status only; no other role has an MCP tool", () => {
  assert.deepEqual({ ...VERIFY_ROLE_TOOLS }, { tester: ["verify_run", "verify_trust"], validator: ["verify_status"] });
  for (const role of ROLES) {
    const tools = toolsOf(role);
    const mcp = tools.filter((t) => t.startsWith("mcp__"));
    if (VERIFY_ROLES.includes(role)) {
      assert.deepEqual([...mcp].sort(), verifyToolNames(VERIFY_ROLE_TOOLS[role]).sort(), `${role}: exactly its verify tools, both prefixes`);
    } else {
      assert.deepEqual(mcp, [], `${role}: no MCP tool`);
    }
  }
  assert.deepEqual([...VERIFY_ROLES], ["tester", "validator"]);
  // The validator is read-only: it never holds a tool that runs the repo's scripts or writes the engine's state.
  assert.ok(!toolsOf("validator").some((t) => /verify_(run|trust)$/.test(t)), "validator: verify_status only");
  assert.ok(!toolsOf("tester").some((t) => /verify_status$/.test(t)), "tester: no status tool, it makes the claim and the gate reads the record");
  // The rest of each list is what the role had before: the validator stays shell-less and edit-less.
  assert.deepEqual(toolsOf("tester").filter((t) => !t.startsWith("mcp__")), ["Read", "Grep", "Glob", "Bash"]);
  assert.deepEqual(toolsOf("validator").filter((t) => !t.startsWith("mcp__")), ["Read", "Grep", "Glob"]);
  // The source files say the same as the rendered ones (the lists are not built in code).
  for (const r of SRC.roles) assert.equal(String(r.front.tools.join(", ")), String(roleFront(r.front.name).tools));
});

/** The backticked snake_case words in a text: tool names. */
const toolWords = (text) => [...new Set([...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]))].sort();

test("carve-out: the 'never run memory commands' rule stays, and only the role's own verify tools are excepted from it", () => {
  for (const role of ["tester", "validator"]) {
    assert.deepEqual(toolWords(roleBody(role)), [...VERIFY_ROLE_TOOLS[role]].sort(), `${role}: names exactly its tools`);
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
  // The validator is read-only: verify_run and verify_trust (they run scripts and write state) are refused on it, and the tester has no status tool.
  assert.deepEqual(rules(withTools("validator", [NAMES[0]])), ["agents/validator.md:mcp-tools", "agents/validator.md:read-only"]);
  assert.deepEqual(rules(withTools("validator", [NAMES[2]])), ["agents/validator.md:mcp-tools", "agents/validator.md:read-only"]);
  assert.deepEqual(rules(withTools("validator", [], [NAMES[4]])), ["agents/validator.md:verify-tools"]);
  assert.deepEqual(rules(withTools("tester", [NAMES[4]])), ["agents/tester.md:mcp-tools"]);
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


test("a pass: verify_run runs in the run's worktree naming the run, the read-only step reads the engine's record, and the verdict is that record", async () => {
  for (const name of PRESETS) {
    const r = runRepo(TAP, { withTrustChange: true });
    const { calls, result, error, tester, gate } = await verified(name, r);
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.ok(tester.seen.length >= 1, `${name}: the tester called the verify tools`);
    for (const s of tester.seen) {
      assert.deepEqual(s.runArgs, { cwd: fwd(r.wt), budget: "agent", run: RUN_ID }, `${name}: verify_run in the run's worktree, agent budget, the run named`);
      assert.deepEqual(s.trustArgs, { cwd: fwd(r.wt), base: r.base, run: RUN_ID }, `${name}: verify_trust against the run's base snapshot`);
      assert.match(s.ran, /^verdict: pass$/m, name);
      assert.match(s.ran, /\(linked worktree\)/, `${name}: the engine saw a linked worktree`);
    }
    // The state landed under the worktree's own folder, not the project's.
    assert.ok(fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: the worktree has a run`);
    assert.ok(!fs.existsSync(lastRunPath(r.project, { env: r.env })), `${name}: the main folder has none`);
    assert.match(verifyStatusTool({ cwd: r.wt }, { projectDir: r.project, env: r.env }), /^Last verify run: PASS/);
    // One read-only step after each verifying tester, by the validator, asking for the record against the tester's own snapshot.
    const gates = gateCalls(calls);
    assert.equal(gates.length, tester.seen.length, `${name}: one gate step per verifying tester`);
    for (const g of gates) assert.match(g.prompt, new RegExp(`"cwd": "[^"]+", "run": "${RUN_ID}", "expect": "end-\\d+"`), name);
    for (const s of gate.seen) {
      assert.match(s.text, /^record-verdict: pass$/m, name);
      assert.match(s.text, /^fingerprint: match$/m, name);
      assert.match(s.text, /^trust-flags: 0$/m, name);
    }
    // The review input carries the verdict and the trust line, from the record.
    const inputs = reviewInputs(calls);
    assert.ok(inputs.length >= 1, `${name}: a reviewer ran`);
    for (const p of inputs) {
      assert.match(p, /Verification evidence/, name);
      assert.match(p, /- verify_run: pass$/m, name);
      assert.ok(p.includes(`base snapshot ${r.base}`), `${name}: the base is named`);
      assert.match(p, /- verify_trust: none \(the engine's trust record\)\. A skipped, weakened or deleted test is a finding to check\./, name);
    }
    assert.equal(result.verification.verdict, "pass", name);
    assert.equal(result.verification.passed, true, name);
    assert.equal(result.verification.bound, true, name);
    // The verify tester brief is the only one that carries the ask; the order is checks, verify, then the snapshot lines.
    const ask = calls.filter((c) => c.opts.agentType === "flow:tester" && c.prompt.includes("verify_run"));
    assert.ok(ask.length >= 1, name);
    for (const c of ask) assert.ok(c.prompt.indexOf("npm test") < c.prompt.indexOf("verify_run"), `${name}: after the checks`);
  }
});

test("the engine's record: last-run.json carries the folder, session and the tree fingerprint, and verify_status judges it against a snapshot of the run", async () => {
  const r = runRepo(TAP);
  const o = { projectDir: r.project, env: r.env };
  assert.match(await verifyRunTool({ cwd: r.wt, budget: "agent", run: RUN_ID }, o), /^verdict: pass$/m);
  const rec = JSON.parse(fs.readFileSync(lastRunPath(r.wt, { env: r.env }), "utf8"));
  assert.equal(rec.tree, treeOf(r.wt, { env: r.env }), "the record names the tree the checks left");
  assert.match(rec.tree, /^[0-9a-f]{40}$/);
  assert.equal(rec.cwd, r.wt);
  assert.ok(rec.session);
  snapshot(r, "end-1");
  const st = (expect) => verifyStatusTool({ cwd: r.wt, run: RUN_ID, expect }, o);
  assert.match(st("end-1"), /^fingerprint: match$/m);
  assert.match(st("end-1"), new RegExp(`^record-tree: ${rec.tree}$`, "m"));
  assert.match(st("end-1"), new RegExp(`^record-folder: ${r.wt.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}$`, "m"));
  // The tree changes after the run: the next snapshot is another tree and the same record is stale for it.
  fs.appendFileSync(path.join(r.wt, "index.js"), "// round 2 edit\n");
  snapshot(r, "end-2");
  assert.match(st("end-2"), /^fingerprint: stale/m);
  assert.match(st("end-1"), /^fingerprint: match$/m, "the old snapshot still matches the old record");
  // A snapshot that was never taken, or a ref that is not a tree: unknown, never a match.
  assert.match(st("end-9"), /^fingerprint: unknown/m);
  assert.match(st("not-a-ref"), /^fingerprint: unknown/m);
  // Without `run` the answer is the ordinary one: no record lines.
  assert.doesNotMatch(verifyStatusTool({ cwd: r.wt }, o), /record-verdict/);
});

test("the engine's trust record: flags, base and tree, for the folder the tool ran in", async () => {
  const r = runRepo(TAP, { files: { "a.test.js": "test('a', () => { expect(1).toBe(1); });\n" } });
  fs.writeFileSync(path.join(r.wt, "a.test.js"), "test.skip('a', () => { expect(1).toBe(1); });\n");
  const o = { projectDir: r.project, env: r.env };
  assert.match(await verifyTrustTool({ cwd: r.wt, base: r.base, run: RUN_ID }, o), /skip-added/);
  const t = JSON.parse(fs.readFileSync(lastTrustPath(r.wt, { env: r.env }), "utf8"));
  assert.equal(t.flags, 1);
  assert.equal(t.base, r.base);
  assert.equal(t.tree, treeOf(r.wt, { env: r.env }));
  snapshot(r, "end-1");
  const st = verifyStatusTool({ cwd: r.wt, run: RUN_ID, expect: "end-1" }, o);
  assert.match(st, /^trust-flags: 1$/m);
  assert.match(st, new RegExp(`^trust-base: ${r.base}$`, "m"));
  assert.match(st, /^trust-fingerprint: match$/m);
  // a base that is not a commit: no flag count at all
  await verifyTrustTool({ cwd: r.wt, base: "nope", run: RUN_ID }, o);
  assert.match(verifyStatusTool({ cwd: r.wt, run: RUN_ID, expect: "end-1" }, o), /^trust-flags: unknown$/m);
});

test("verify_trust flags reach the verdict from the engine's trust record: a skipped test makes a pass not a clean pass, whatever the tester typed", async () => {
  for (const typed of ["VERIFY-TRUST: 1 trust flag", "VERIFY-TRUST: none"]) {
    const r = runRepo(TAP, { files: { "a.test.js": "test('a', () => { expect(1).toBe(1); });\n" } });
    fs.writeFileSync(path.join(r.wt, "a.test.js"), "test.skip('a', () => { expect(1).toBe(1); });\n");
    const { calls, result, tester } = await verified("build-run", r, { tester: { edit: (l) => l.map((x) => (x.startsWith("VERIFY-TRUST") ? typed : x)) } });
    assert.match(tester.seen[0].trust, /skip-added/);
    assert.equal(result.verification.verdict, "pass-with-trust-flags", typed);
    assert.equal(result.verification.passed, false, typed);
    assert.equal(result.verification.flags, 1, typed);
    assert.equal(result.notVerified, true, "not a clean pass: the run is not done");
    const p = reviewInputs(calls)[0];
    assert.match(p, /- verify_trust: 1 flag\(s\) \(the engine's trust record\)/);
    assert.match(p, /PASS WITH TRUST FLAGS.*This is not a pass/);
  }
  // verify_trust never called: the pass has no trust record, so it is not clean either
  const r = runRepo(TAP);
  const { result } = await verified("build-run", r, { tester: { skipTrust: true } });
  assert.equal(result.verification.verdict, "pass-trust-unchecked");
  assert.equal(result.verification.passed, false);
});

/** Every verdict that is not `pass`, from the real engine: never reported as a pass. */
test("never a pass: counts-unknown from the real engine reaches the review input and the result as not a pass", async () => {
  for (const name of PRESETS) {
    const r = runRepo(PLAIN);
    const { calls, result, error, tester } = await verified(name, r);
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

test("the engine's non-pass word stands, whatever the tester typed over it", async () => {
  const r = runRepo(TAP_FAIL);
  const { result, tester } = await verified("build-run", r, { tester: { edit: (l) => l.map((x) => (x === "VERIFY-RUN: fail" ? "VERIFY-RUN: pass" : x)) } });
  assert.match(tester.seen[0].ran, /^verdict: fail/m);
  assert.equal(result.verification.verdict, "fail");
  assert.equal(result.verification.claimed, "pass", "the claim is kept, as a claim");
  assert.equal(result.verification.passed, false);
});


/* ---- item 4: a verdict that is not a clean pass stops a loop from finishing */

test("with the memory server up, anything but a clean pass is not done: fix proves nothing, iterate cannot stop, build and parallel get a fix round or say not verified", async () => {
  const STOP = (prompt, opts) => (opts.agentType === "flow:evaluator" ? "STOP" : other(prompt, opts));
  // fix: counts-unknown -> proved false, no review
  let r = runRepo(PLAIN);
  let x = await verified("fix-run", r);
  assert.equal(x.result.state, "unproved");
  assert.equal(x.result.reason, "not-verified");
  assert.equal(x.result.proved, false);
  assert.equal(x.result.verification.verdict, "counts-unknown");
  assert.equal(x.calls.filter((c) => c.opts.agentType === "flow:reviewer").length, 0, "no review of a change that is not verified");
  // fix control: a clean pass is proved
  r = runRepo(TAP);
  x = await verified("fix-run", r);
  assert.equal(x.result.state, "done");
  assert.equal(x.result.proved, true);
  assert.equal(x.result.verification.verdict, "pass");
  // iterate: an evaluator that always says STOP cannot end the loop on a non-pass; the next round is told
  r = runRepo(PLAIN);
  x = await verified("iterate-run", r, { gate: { base: STOP } });
  assert.equal(x.result.verdict, "CONTINUE");
  assert.equal(x.result.notVerified, true);
  assert.equal(x.result.rounds, 5);
  assert.equal(x.calls.filter((c) => c.opts.agentType === "flow:evaluator").length, 0, "the evaluator is not even asked");
  assert.ok(x.calls.filter((c) => c.opts.label?.startsWith("build-") && /The change is not verified yet/.test(c.prompt)).length >= 1, "the next build is told");
  // iterate control: a clean pass lets it stop
  r = runRepo(TAP);
  x = await verified("iterate-run", r, { gate: { base: STOP } });
  assert.equal(x.result.verdict, "STOP");
  assert.equal(x.result.rounds, 1);
  assert.equal(x.result.notVerified, false);
  // build and parallel: a fix round that names the verification, then the result says not verified
  for (const name of ["build-run", "parallel-run"]) {
    r = runRepo(PLAIN);
    x = await verified(name, r);
    assert.equal(x.result.notVerified, true, name);
    assert.equal(x.result.rounds, 2, `${name}: a fix round`);
    assert.ok(x.calls.some((c) => c.opts.label === "fix-1" && /The change is not verified yet, so fix what keeps it from passing/.test(c.prompt)), `${name}: the fix round is told why`);
    assert.equal(x.calls.filter((c) => c.opts.agentType === "flow:tester" && c.prompt.includes("verify_run")).length, 2, `${name}: verified again`);
    r = runRepo(TAP);
    x = await verified(name, r);
    assert.equal(x.result.notVerified, false, name);
    assert.equal(x.result.rounds, 1, name);
  }
});

/* ---------------------------------------------------------------- fallback: no memory server */

test("fallback: without the memory server flows says verification was not run and never claims a pass; the loops go on as before", async () => {
  for (const name of PRESETS) {
    const r = runRepo(TAP);
    const { calls, result, error, tester } = await verified(name, r, { tester: { hasTools: false }, gate: { hasTools: false } });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.equal(tester.seen.length, 0, `${name}: nothing was called`);
    assert.equal(result.verification.verdict, "unavailable", name);
    assert.equal(result.verification.passed, false, name);
    assert.notEqual(result.notVerified, true, `${name}: nothing could be verified, so nothing is held back`);
    if (name === "fix-run") assert.equal(result.proved, true);
    for (const p of reviewInputs(calls)) {
      assert.match(p, /- verify_run: NOT RUN \(the memory server's verify tools were not available; the checks ran as plain commands and carry no verify evidence\)\. This is not a pass/, name);
      assert.match(p, /- verify_trust: not checked/, name);
    }
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: no verify state was written`);
  }
  // a tester that says `unavailable` while the engine has a record for the workspace is a mismatch, not an excuse
  const r = runRepo(TAP);
  assert.match(await verifyRunTool({ cwd: r.wt, budget: "agent", run: RUN_ID }, { projectDir: r.project, env: r.env }), /^verdict: pass$/m);
  const liar = async (prompt) => ["PROVED: yes", "VERIFY-RUN: unavailable", ...snaps(r, prompt)].join("\n");
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester: liar, other: gated(r) });
  assert.equal(result.verification.verdict, "mismatch");
  // the roles tell the tester what to say when the tools are missing
  assert.match(roleBody("tester"), /VERIFY-RUN: unavailable/);
  assert.match(roleBody("tester"), /plain commands and carry no verify evidence/);
  assert.match(roleBody("validator"), /Without the tool, print `unavailable` between the two lines/);
});

/* ---------------------------------------------------------------- work modes */

test("read-only and plan-only runs skip verify_run: the engine answers not-run, nothing runs or is written, and it is never a pass", async () => {
  for (const mode of [["read-only"], ["plan-only"], ["read-only", "nonstop"], ["plan-only", "guided"]]) {
    const r = runRepo(TAP);
    const session = `flows-${mode.join("_")}`;
    writeMode(session, mode, "user", { root: adRoot({ env: r.env }) });
    const env = { ...r.env, AD_SESSION_ID: session };
    const { calls, result, tester } = await verified("build-run", r, { tester: { env }, gate: { env } });
    const label = mode.join("+");
    assert.match(tester.seen[0].ran, /^verdict: not-run /m, label);
    assert.match(tester.seen[0].ran, /Ran nothing: work mode/, label);
    assert.equal(result.verification.verdict, "not-run", label);
    assert.equal(result.verification.passed, false, label);
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${label}: nothing ran, nothing written`);
    for (const p of reviewInputs(calls)) assert.match(p, /- verify_run: NOT RUN \(the engine ran nothing: .*\)\. This is not a pass/, label);
    assert.equal(result.notVerified, false, `${label}: nobody is waited for, the plain checks decide`);
  }
  // the control: a session with no restricting mode runs
  const r = runRepo(TAP);
  writeMode("flows-open", [], "user", { root: adRoot({ env: r.env }) });
  const env = { ...r.env, AD_SESSION_ID: "flows-open" };
  const { result } = await verified("build-run", r, { tester: { env }, gate: { env } });
  assert.equal(result.verification.verdict, "pass");
});

test("the workflow ask never names a path outside the run, a budget but agent, or a shell route to the memory package", () => {
  for (const name of PRESETS) {
    const js = TREE[`workflows/${name}.js`];
    assert.match(js, /"budget": "agent"/, name);
    assert.match(js, /"run": "' \+ A\.runId/, `${name}: every verify call names its run`);
    assert.doesNotMatch(js, /"budget": "full"|verify\.mjs|CLAUDE_PLUGIN_ROOT/, name);
  }
});

test("caps: the verification read is inside every preset's widest path, so no loop is cut off by it", () => {
  const CAPS = JSON.parse(fs.readFileSync(new URL("../flows/tiers.json", import.meta.url), "utf8")).presets;
  assert.equal(CAPS.build.perRun, 14); // implement, tester, gate, 4 review, fix, tester, gate, 4 review
  assert.equal(CAPS.iterate.perRound, 6); // build, tester, gate, review, validate, evaluate
  assert.equal(CAPS.iterate.perRun, 1 + 5 * 6);
  assert.equal(CAPS.fix.perRun, 9); // baseline, reproduce, scout, planner, fix, prove, gate, review, validate
});

test("the memory server's copy of the run id shape and the run records' folder equals flows' own, and it imports no flows code", () => {
  assert.equal(String(gate.RUN_ID), String(guard.RUN_ID));
  assert.equal(gate.flowsDir("/x"), guard.flowsDir("/x"));
  for (const f of ["flows-gate.mjs", "fingerprint.mjs", "api.mjs", "status.mjs"]) {
    const text = fs.readFileSync(new URL(`../src/verify/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /from "\.\.\/flows\//, `${f}: the memory server carries no flows code`);
  }
});

