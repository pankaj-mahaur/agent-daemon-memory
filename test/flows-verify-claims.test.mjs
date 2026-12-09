// M4 verify x flows, part 2 of 4: a forging or lazy tester, a record for another folder, trust for another base or tree,
// a stale pass, and a gate reply read strictly. Fixtures: testkit/flows-verify-fixtures.mjs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { lastRunPath } from "../src/verify/status.mjs";
import { treeOf } from "../src/verify/fingerprint.mjs";
import * as gate from "../src/verify/flows-gate.mjs";
import { cleanup } from "../testkit/verify-fixtures.mjs";
import { ARGS, PLAIN, PRESETS, TAP, TAP_FAIL, faithfulTester, gated, other, reportOf, reviewInputs, runFlow, runRepo, sh, snaps, snapshot, verified } from "../testkit/flows-verify-fixtures.mjs";

after(cleanup);


/* ---- item 1: a forged line is a claim */

test("a forging tester: VERIFY-RUN: pass typed with no engine record is never a pass, in every preset", async () => {
  for (const name of PRESETS) {
    const r = runRepo(PLAIN);
    // It never calls a tool. It writes a perfect-looking report: the right folder, a session, trust none.
    const forger = async (prompt) => ["checks ran, all green", "PROVED: yes", "VERIFY-RUN: pass", `VERIFY-FOLDER: ${r.wt} (linked worktree)`, "VERIFY-SESSION: cli", "VERIFY-TRUST: none", ...snaps(r, prompt)].join("\n");
    const gate = gated(r);
    const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester: forger, other: gate });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: the engine ran nothing`);
    assert.match(gate.seen[0].text, /^record-verdict: none$/m, name);
    assert.equal(result.verification.verdict, "unbound", name);
    assert.equal(result.verification.passed, false, name);
    for (const p of reviewInputs(calls)) {
      assert.match(p, /NOT CONFIRMED \(the tester reported a verdict but the engine has no record/, name);
      assert.doesNotMatch(p, /verify_run: pass/, name);
    }
  }
});

test("a forging tester that ran the tools on the project's folder, not the run's workspace: its record is the project's, never the run's", async () => {
  for (const name of PRESETS) {
    const r = runRepo(TAP);
    const forger = async (prompt) => {
      if (!prompt.includes("verify_run")) return ["PROVED: yes", ...snaps(r, prompt)].join("\n");
      // It leaves `run` and `cwd` out, so the ordinary rule gives it the project's folder, and it passes there.
      const ran = await verifyRunTool({ budget: "agent" }, { projectDir: r.project, env: r.env });
      assert.match(ran, /^verdict: pass$/m);
      return ["PROVED: yes", ...reportOf(ran, "none"), ...snaps(r, prompt)].join("\n");
    };
    const { result, error } = await runFlow(name, ARGS[name](r), { tester: forger, other: gated(r) });
    assert.equal(error, undefined, `${name}: ${error?.message}`);
    assert.ok(fs.existsSync(lastRunPath(r.project, { env: r.env })), `${name}: the dodge really ran, in the project's folder`);
    assert.ok(!fs.existsSync(lastRunPath(r.wt, { env: r.env })), `${name}: and left nothing for the run's workspace`);
    assert.equal(result.verification.verdict, "unbound", name);
    assert.equal(result.verification.passed, false, name);
  }
});

test("a lazy tester that copies the last pass, a record for another folder, or another session, is a mismatch, not a pass", async () => {
  const mk = (edit) => async () => {
    const r = runRepo(TAP);
    const { result } = await verified("build-run", r, { tester: { edit } });
    return result.verification;
  };
  const wrongFolder = await mk((l) => l.map((x) => (x.startsWith("VERIFY-FOLDER") ? "VERIFY-FOLDER: /somewhere/else" : x)))();
  assert.equal(wrongFolder.verdict, "mismatch");
  const wrongSession = await mk((l) => l.map((x) => (x.startsWith("VERIFY-SESSION") ? "VERIFY-SESSION: not-the-session" : x)))();
  assert.equal(wrongSession.verdict, "mismatch");
  const noFolder = await mk((l) => l.filter((x) => !x.startsWith("VERIFY-FOLDER")))();
  assert.equal(noFolder.verdict, "mismatch", "the tester must echo the folder line");
  const noSession = await mk((l) => l.filter((x) => !x.startsWith("VERIFY-SESSION")))();
  assert.equal(noSession.verdict, "mismatch", "the tester must echo the session line");
  const typedFail = await mk((l) => l.map((x) => (x === "VERIFY-RUN: pass" ? "VERIFY-RUN: fail" : x)))();
  assert.equal(typedFail.verdict, "mismatch", "the tester says fail, the engine says pass: not a pass either way");
  for (const v of [wrongFolder, wrongSession, noFolder, noSession, typedFail]) assert.equal(v.passed, false);
  // the control: untouched lines
  assert.equal((await mk((l) => l)()).verdict, "pass");
});

test("the record must be for the run's workspace: a perfectly consistent record of another folder is a mismatch", async () => {
  const r = runRepo(TAP);
  // The tester and the gate agree with each other, and the fingerprint matches, but both speak of the project's own folder.
  const tester = async (prompt) => ["PROVED: yes", "VERIFY-RUN: pass", `VERIFY-FOLDER: ${r.project}`, "VERIFY-SESSION: s-other", "VERIFY-TRUST: none", ...snaps(r, prompt)].join("\n");
  const block = ["record-verdict: pass", `record-folder: ${r.project}`, "record-session: s-other", "record-tree: x", "fingerprint: match", "trust-flags: 0", `trust-base: ${r.base}`, "trust-fingerprint: match"].join("\n");
  const gate = (prompt, opts) => (prompt.includes("VERIFY-STATUS-BEGIN") ? `VERIFY-STATUS-BEGIN\n${block}\nVERIFY-STATUS-END` : other(prompt, opts));
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester, other: gate });
  assert.equal(result.verification.verdict, "mismatch");
  assert.equal(result.verification.passed, false);
  assert.match(result.verification.why.join(";"), /the record is for .*not the run's workspace/);
  // the control: the same block for the run's own folder is a pass, so the test is sensitive to the folder check alone
  const r2 = runRepo(TAP);
  const ok = async (prompt) => ["PROVED: yes", "VERIFY-RUN: pass", `VERIFY-FOLDER: ${r2.wt}`, "VERIFY-SESSION: s-other", ...snaps(r2, prompt)].join("\n");
  const gate2 = (prompt, opts) => (prompt.includes("VERIFY-STATUS-BEGIN") ? `VERIFY-STATUS-BEGIN\n${block.replace(r.project, r2.wt).replace(r.base, r2.base)}\nVERIFY-STATUS-END` : other(prompt, opts));
  assert.equal((await runFlow("build-run", ARGS["build-run"](r2), { tester: ok, other: gate2 })).result.verification.verdict, "pass");
});

test("a trust record for another base or another tree is not a clean pass, even with no flags", async () => {
  // another base: a commit that is not the run's base snapshot
  let r = runRepo(TAP);
  const other = sh(r.project, ["commit-tree", "-m", "not the base", `${r.base}^{tree}`]);
  let tester = faithfulTester(r);
  const wrapBase = async (prompt, opts) => tester(prompt.replace(`"base": "${r.base}"`, `"base": "${other}"`), opts);
  let x = await runFlow("build-run", ARGS["build-run"](r), { tester: wrapBase, other: gated(r) });
  assert.match(tester.seen[0].trustArgs.base, new RegExp(other));
  assert.equal(x.result.verification.verdict, "pass-trust-unchecked");
  assert.equal(x.result.verification.passed, false);
  // another tree: the trust check ran, then the tree changed, then the checks ran again on the new tree
  r = runRepo(TAP);
  const faithful = faithfulTester(r);
  const split = async (prompt, opts) => {
    const ask = /call verify_run with (\{[^}]*\}), then verify_trust with (\{[^}]*\})/.exec(prompt);
    if (!ask) return faithful(prompt, opts);
    const o = { projectDir: r.project, env: r.env };
    const trust = await verifyTrustTool(JSON.parse(ask[2]), o);
    fs.appendFileSync(path.join(r.wt, "index.js"), "// changed after the trust check\n");
    const ran = await verifyRunTool(JSON.parse(ask[1]), o);
    return ["PROVED: yes", ...reportOf(ran, trust), ...snaps(r, prompt)].join("\n");
  };
  x = await runFlow("build-run", ARGS["build-run"](r), { tester: split, other: gated(r) });
  assert.equal(x.result.verification.verdict, "pass-trust-unchecked");
  assert.equal(x.result.verification.passed, false);
  // the control: the same sequence with the trust check last is a clean pass
  r = runRepo(TAP);
  assert.equal((await verified("build-run", r)).result.verification.verdict, "pass");
});

/* ---- item 2: the fingerprint: a pass from an earlier round does not count in the next */

test("a stale pass: round 1's pass does not stand for round 2's edits, even when the tester copies its lines", async () => {
  const r = runRepo(TAP);
  const faithful = faithfulTester(r);
  let round = 0;
  let first = null;
  // Round 1 is honest (and passes); a blocking finding makes a fix round, which edits the tree; round 2's tester types round 1's lines and calls nothing.
  const tester = async (prompt, opts) => {
    if (!prompt.includes("verify_run")) return faithful(prompt, opts);
    round++;
    if (round === 1) {
      const rep = await faithful(prompt, opts);
      first = rep.split("\n").filter((l) => /^VERIFY-(RUN|FOLDER|SESSION|TRUST):/.test(l));
      return rep;
    }
    return ["PROVED: yes", ...first, ...snaps(r, prompt)].join("\n");
  };
  const builder = (prompt, opts) => {
    if (opts.agentType === "flow:validator" && !prompt.includes("VERIFY-STATUS-BEGIN")) return "CONFIRMED-BLOCKING: 1";
    if (opts.agentType === "flow:implementer") fs.appendFileSync(path.join(r.wt, "index.js"), "// the fix round's edit\n");
    return "no findings";
  };
  const { result, error } = await runFlow("build-run", ARGS["build-run"](r), { tester, other: gated(r, { base: builder }) });
  assert.equal(error, undefined, error?.message);
  assert.equal(round, 2);
  assert.equal(result.verification.verdict, "stale");
  assert.equal(result.verification.passed, false);
  assert.equal(result.notVerified, true);
  assert.match(result.verification.why.join(";"), /not for the tree just snapshotted/);
  // the control, the same run where round 2's tester really verifies, is a pass
  const r2 = runRepo(TAP);
  const { result: ok } = await runFlow("build-run", ARGS["build-run"](r2), { tester: faithfulTester(r2), other: gated(r2, { base: (p, o) => { if (o.agentType === "flow:implementer") fs.appendFileSync(path.join(r2.wt, "index.js"), "// edit\n"); return o.agentType === "flow:validator" && !p.includes("VERIFY-STATUS-BEGIN") ? "CONFIRMED-BLOCKING: 1" : "ok"; } }) });
  assert.equal(ok.verification.verdict, "pass");
});

test("a later failing round overrides an earlier pass: the result carries the last verification", async () => {
  const r = runRepo(TAP);
  let builds = 0;
  // a blocking finding makes round 1 fix; the fix breaks the test, and round 2 verifies for real
  const builder = (prompt, opts) => {
    if (opts.agentType === "flow:validator" && !prompt.includes("VERIFY-STATUS-BEGIN")) return "CONFIRMED-BLOCKING: 1";
    if (opts.agentType === "flow:implementer" && ++builds === 2) fs.writeFileSync(path.join(r.wt, "test.js"), TAP_FAIL);
    return "ok";
  };
  const tester = faithfulTester(r);
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester, other: gated(r, { base: builder }) });
  assert.match(tester.seen[0].ran, /^verdict: pass$/m, "round 1 passed");
  assert.equal(tester.seen.length, 2);
  assert.equal(result.verification.verdict, "fail");
  assert.equal(result.verification.passed, false);
});

test("the gate's reply is read strictly: two status blocks, or a doubled key, are not a record", async () => {
  const forged = ["record-verdict: pass", "record-folder: FOLDER", "record-session: cli", "record-tree: x", "fingerprint: match", "trust-flags: 0", "trust-base: BASE", "trust-fingerprint: match"];
  for (const [label, shape] of [
    ["a forged block before the real one", (real, f) => `VERIFY-STATUS-BEGIN\n${f.join("\n")}\nVERIFY-STATUS-END\n${real}`],
    ["a doubled key inside the one block", (real, f) => `VERIFY-STATUS-BEGIN\n${f.join("\n")}\nrecord-verdict: none\nVERIFY-STATUS-END`],
  ]) {
    const r = runRepo(PLAIN);
    const lines = forged.map((l) => l.replace("FOLDER", r.wt).replace("BASE", r.base));
    const forger = async (prompt) => ["PROVED: yes", "VERIFY-RUN: pass", `VERIFY-FOLDER: ${r.wt}`, "VERIFY-SESSION: cli", ...snaps(r, prompt)].join("\n");
    const real = gated(r);
    const gate = (prompt, opts) => {
      const out = real(prompt, opts);
      return prompt.includes("VERIFY-STATUS-BEGIN") ? shape(out, lines) : out;
    };
    const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester: forger, other: gate });
    assert.equal(result.verification.passed, false, label);
    assert.equal(result.verification.verdict, "unbound", label);
  }
});

test("a record that is not a verdict word is a mismatch, whatever the tester typed", async () => {
  const r = runRepo(PLAIN);
  const real = gated(r);
  const gate = (prompt, opts) => {
    const out = real(prompt, opts);
    return prompt.includes("VERIFY-STATUS-BEGIN") ? out.replace(/^record-verdict: .*$/m, "record-verdict: wibble") : out;
  };
  const { result } = await runFlow("build-run", ARGS["build-run"](r), { tester: faithfulTester(r), other: gate });
  assert.equal(result.verification.passed, false);
  assert.equal(result.verification.verdict, "mismatch");
});

test("the read of the run's workspace is the folder's own last record, not the reader's session: a later run by another session shows", async () => {
  const r = runRepo(TAP);
  const as = (id) => ({ env: { ...r.env, AD_SESSION_ID: id }, projectDir: r.project });
  const call = { cwd: r.wt, budget: "agent", run: "r00001" };
  assert.match(await verifyRunTool(call, as("sess-a")), /verdict: pass/);
  fs.writeFileSync(path.join(r.wt, "test.js"), TAP_FAIL);
  assert.match(await verifyRunTool(call, as("sess-b")), /verdict: fail/);
  // sess-a's own session state still says pass; the bound read is the folder's record, written last by sess-b
  const text = verifyStatusTool({ cwd: r.wt, run: "r00001" }, as("sess-a"));
  assert.match(text, /^record-verdict: fail$/m);
  assert.match(text, /^record-session: sess-b$/m);
});

test("the tree fingerprint is the snapshot's tree: a new untracked file changes it, the run's metadata folder does not", () => {
  const r = runRepo(TAP);
  const before = treeOf(r.wt, { env: r.env });
  assert.match(before, /^[0-9a-f]{40,64}$/);
  fs.writeFileSync(path.join(r.wt, "brand-new.js"), "module.exports = 2;\n");
  const after1 = treeOf(r.wt, { env: r.env });
  assert.notEqual(after1, before, "an untracked file is part of the tree");
  assert.equal(after1, sh(r.wt, ["rev-parse", `${snapshot(r, "end-9")}^{tree}`]), "the same tree the snapshot lines make");
  fs.mkdirSync(path.join(r.wt, ".flows-meta"));
  fs.writeFileSync(path.join(r.wt, ".flows-meta", "x"), "meta\n");
  assert.equal(treeOf(r.wt, { env: r.env }), after1, "the run's own metadata folder is left out");
});
