// M4 verify x flows, part 4 of 4: the exact words and engine words, typed words with no record, refused calls with the
// engine's reason, and the flows gate (a call works in its run's workspace only). Fixtures: testkit/flows-verify-fixtures.mjs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { lastRunPath } from "../src/verify/status.mjs";
import * as gate from "../src/verify/flows-gate.mjs";
import { cleanup, git, tmpDir } from "../testkit/verify-fixtures.mjs";
import { ARGS, PLAIN, PRESETS, RUN_ID, TAP, TAP_FAIL, faithfulTester, gated, other, reportOf, reviewInputs, runFlow, runRepo, setRunState, snaps, verified, shellVerify } from "../testkit/flows-verify-fixtures.mjs";

after(cleanup);


test("exact verdicts, the other half: a word that is exactly one reads as it is, every engine word passes through, a mixed report is not a pass", async () => {
  // and the words that are exactly one, with or without trailing blanks or a markdown prefix, are read as they are
  for (const [line, want] of [["VERIFY-RUN: pass", "pass"], ["VERIFY-RUN: pass   ", "pass"], ["> VERIFY-RUN: pass", "pass"], ["- VERIFY-RUN: pass", "pass"]]) {
    const r = runRepo(TAP);
    const { result } = await verified("build-run", r, { tester: { edit: (l) => l.map((x) => (x === "VERIFY-RUN: pass" ? line : x)) } });
    assert.equal(result.verification.verdict, want, JSON.stringify(line));
  }
  // every engine word is passed through as the word it is
  const words = { "counts-unknown": PLAIN, fail: TAP_FAIL };
  for (const [word, body] of Object.entries(words)) {
    const r = runRepo(body);
    const { result } = await verified("build-run", r);
    assert.equal(result.verification.verdict, word);
    assert.equal(result.verification.passed, false);
  }
  // a mixed report is not a pass either, in both orders; so is a missing line
  const mixed = [["a pass and then a counts-unknown", ["VERIFY-RUN: pass", "VERIFY-RUN: counts-unknown"]], ["counts-unknown and then a pass", ["VERIFY-RUN: counts-unknown", "VERIFY-RUN: pass"]], ["a pass and an empty word", ["VERIFY-RUN: pass", "VERIFY-RUN:"]], ["a quoted pass in prose", ["the brief said VERIFY-RUN: pass but I could not call it"]]];
  for (const [label, lines] of mixed) {
    const r = runRepo(TAP);
    const { result } = await verified("build-run", r, { tester: { edit: (l) => [...lines, ...l.filter((x) => !x.startsWith("VERIFY-RUN"))] } });
    assert.equal(result.verification.passed, false, label);
    assert.notEqual(result.verification.verdict, "pass", label);
  }
});

test("typed words with no record at all: nothing but a typed pass is renamed, and none is ever a pass", async () => {
  const words = ["pass", "fail", "incomplete", "counts-unknown", "nothing", "no-tests", "not-run", "refused", "unavailable", "weird-word", "constructor", "PASSED", "__proto__", "toString"];
  const want = (w) => (w === "pass" ? "unbound" : ["weird-word", "constructor", "PASSED", "__proto__", "toString"].includes(w) ? "unreadable" : w);
  for (const w of words) {
    const r = runRepo(PLAIN);
    const typer = async (prompt) => ["PROVED: yes", `VERIFY-RUN: ${w}`, ...snaps(r, prompt)].join("\n");
    const { calls, result } = await runFlow("build-run", ARGS["build-run"](r), { tester: typer, other: gated(r) });
    assert.equal(result.verification.verdict, want(w), w);
    assert.equal(result.verification.passed, false, w);
    for (const p of reviewInputs(calls)) assert.doesNotMatch(p, /verify_run: pass/, w);
  }
  const r = runRepo(PLAIN);
  const none = async (prompt) => ["checks ran, all green", "PROVED: yes", ...snaps(r, prompt)].join("\n");
  assert.equal((await runFlow("build-run", ARGS["build-run"](r), { tester: none, other: gated(r) })).result.verification.verdict, "unavailable", "no line at all");
});

/* ---- item 9: refused, with the right reason; and item 3: no cwd, or the project's folder, is refused for a flows call */

test("a refused call: a flows tester that omits cwd or passes the project's folder is refused by the engine, reports `refused` with the engine's reason, and nothing runs", async () => {
  const cases = [
    ["no cwd", {}, /gave no cwd, and a flows call never falls back to the project's folder/],
    ["the project's folder", (r) => ({ cwd: r.project }), /is not flows run r00001's workspace/],
    ["the project's folder, relative", () => ({ cwd: "." }), /is not flows run r00001's workspace/],
    ["another worktree of the repository", (r) => ({ cwd: r.other }), /is not flows run r00001's workspace/],
  ];
  for (const name of PRESETS) {
    for (const [label, spec, reason] of cases) {
      const r = runRepo(TAP);
      r.other = path.join(tmpDir("ad-flows-vxwt2-"), "other");
      git(r.project, ["worktree", "add", "-q", "-b", "other-wt", r.other, "HEAD"]);
      r.other = fs.realpathSync.native(r.other);
      const extra = typeof spec === "function" ? spec(r) : spec;
      const tester = async (prompt) => {
        const ran = await shellVerify({ budget: "agent", run: RUN_ID, ...extra }, { projectDir: r.project, env: r.env });
        const trust = await verifyTrustTool({ base: r.base, run: RUN_ID, ...extra }, { projectDir: r.project, env: r.env });
        assert.match(ran, /^cwd refused: /, `${name}/${label}`);
        assert.match(ran, reason, `${name}/${label}`);
        assert.match(trust, /^cwd refused: /, `${name}/${label}`);
        return ["PROVED: yes", ...reportOf(ran, trust), ...snaps(r, prompt)].join("\n");
      };
      const { calls, result, error } = await runFlow(name, ARGS[name](r), { tester, other: gated(r) });
      assert.equal(error, undefined, `${name}/${label}: ${error?.message}`);
      for (const d of [r.project, r.wt, r.other]) assert.ok(!fs.existsSync(lastRunPath(d, { env: r.env })), `${name}/${label}: no run recorded in ${path.basename(d)}`);
      assert.equal(result.verification.verdict, "refused", `${name}/${label}`);
      assert.equal(result.verification.passed, false, `${name}/${label}`);
      assert.match(result.verification.reason, /^cwd refused: /, `${name}/${label}`);
      assert.match(result.verification.reason, reason, `${name}/${label}: the engine's own reason`);
      for (const p of reviewInputs(calls)) {
        assert.match(p, /- verify_run: REFUSED \(the memory server refused the folder or the call: the run's workspace was not verified\)\. This is not a pass/, `${name}/${label}`);
        assert.ok(p.includes(`Reason given: ${result.verification.reason}`), `${name}/${label}: the reason is in the review input`);
      }
    }
  }
});

test("a cwd outside the repository family is refused by the engine and never reads as a pass", async () => {
  const r = runRepo(TAP);
  const other2 = runRepo(TAP);
  const tester = faithfulTester(r);
  const args = ARGS["build-run"](r);
  const { result } = await runFlow("build-run", { ...args, root: other2.wt }, { tester, other: gated(r) });
  assert.match(tester.seen[0].ran, /not a work tree of this project's repository/);
  assert.doesNotMatch(tester.seen[0].ran, /^verdict: pass/m);
  assert.equal(result.verification.verdict, "refused");
  assert.equal(result.verification.passed, false);
});

test("the flows gate: a call that names its run works in that run's workspace only, for verify_run, verify_trust and verify_status", async () => {
  const r = runRepo(TAP);
  const o = { projectDir: r.project, env: r.env };
  const other3 = path.join(tmpDir("ad-flows-vxwt3-"), "other");
  git(r.project, ["worktree", "add", "-q", "-b", "other-3", other3, "HEAD"]);
  const tools = { run: (a) => shellVerify({ budget: "agent", run: RUN_ID, ...a }, o), trust: (a) => verifyTrustTool({ base: r.base, run: RUN_ID, ...a }, o), status: async (a) => verifyStatusTool({ run: RUN_ID, ...a }, o) };
  for (const [tool, fn] of Object.entries(tools)) {
    for (const [label, a, re] of [
      ["omitted cwd", {}, /gave no cwd/], ["empty cwd", { cwd: "" }, /gave no cwd/], ["the project's folder", { cwd: r.project }, /is not flows run r00001's workspace/],
      ["a subfolder of the workspace", { cwd: path.join(r.wt, ".") + "/sub" }, /not an existing folder/], ["another worktree", { cwd: other3 }, /is not flows run r00001's workspace/],
      ["a folder outside the repository", { cwd: os.tmpdir() }, /not a work tree of this project's repository/],
    ]) {
      const out = await fn(a);
      assert.match(out, /^cwd refused: /, `${tool}/${label}: ${out.slice(0, 120)}`);
      assert.match(out, re, `${tool}/${label}`);
    }
  }
  assert.ok(!fs.existsSync(lastRunPath(r.project, { env: r.env })) && !fs.existsSync(lastRunPath(r.wt, { env: r.env })), "no refused call ran anything");
  // the run's own workspace works for all three
  assert.match(await tools.run({ cwd: r.wt }), /^verdict: pass$/m);
  assert.doesNotMatch(await tools.trust({ cwd: r.wt }), /^cwd refused/);
  assert.match(await tools.status({ cwd: r.wt }), /^record-verdict: pass$/m);
  // ids that are not this run's, unknown, malformed, or of another repository
  assert.match(await verifyRunTool({ cwd: r.wt, run: "nope" }, o), /^cwd refused: run is not a flows run id/);
  assert.match(await verifyRunTool({ cwd: r.wt, run: "r99999" }, o), /^cwd refused: there is no flows run r99999/);
  setRunState(r, "running", { common: fs.realpathSync.native(os.tmpdir()) });
  assert.match(await tools.run({ cwd: r.wt }), /belongs to another repository/);
  // a run with no workspace of its own, in today's record and in one from before `mode` was renamed to `workspace`
  for (const rec of [{ workspace: "critique" }, { workspace: undefined, mode: "critique" }]) {
    setRunState(r, "running", rec);
    assert.match(await tools.run({ cwd: r.wt }), /has no workspace/, JSON.stringify(rec));
  }
  setRunState(r, "running", { workspace: undefined, mode: "workspace" });
  assert.match(await tools.status({ cwd: r.wt }), /^record-verdict: pass$/m, "an older record still names its workspace");
  setRunState(r, "running", { W: path.join(r.wt, "elsewhere") });
  assert.match(await tools.run({ cwd: r.wt }), /is not flows run r00001's workspace/);
  // a run that is not running may be read, never verified again
  setRunState(r, "done");
  assert.match(await tools.run({ cwd: r.wt }), /is done, not running/);
  assert.match(await tools.trust({ cwd: r.wt }), /is done, not running/);
  assert.match(await tools.status({ cwd: r.wt }), /^record-verdict: pass$/m);
  setRunState(r, "dropped");
  assert.match(await tools.status({ cwd: r.wt }), /^cwd refused: .*dropped/);
  // the ordinary rule is unchanged for a call that names no run: the project's folder is its default, and its record is the project's own
  assert.match(await shellVerify({ budget: "agent" }, o), /^verdict: pass$/m);
  assert.ok(fs.existsSync(lastRunPath(r.project, { env: r.env })));
});

test("the project's own folder is never a flows workspace, even when a run record names it as one", async () => {
  const r = runRepo(TAP);
  setRunState(r, "running", { W: r.project });
  for (const tool of [verifyRunTool, verifyTrustTool]) {
    const out = await tool({ cwd: r.project, run: RUN_ID }, { projectDir: r.project, env: r.env });
    assert.match(String(out), /not flows run r00001's workspace|cwd refused/);
  }
  assert.equal(fs.existsSync(lastRunPath(r.project, { env: r.env })), false, "nothing ran in the project's folder");
  assert.match(verifyStatusTool({ cwd: r.project, run: RUN_ID }, { projectDir: r.project, env: r.env }), /cwd refused/);
});
