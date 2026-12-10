// PL1: an amend of a hashed field voids the approval; ticks, notes and risks do not (plan 4.1; acceptance). The approval here is minted the
// way the typed line mints it (approvePlan), and read the way every reader reads it (approvalState).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { amendPlan, readPlan, submitPlan, writePlan } from "../src/packs/plan/store.mjs";
import { approvalState } from "../src/packs/plan/approval.mjs";
import { approvePlan } from "../src/packs/plan/approve-hook.mjs";
import { planCode } from "../src/packs/plan/approval.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-amend-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
function approved() {
  const dir = path.join(TMP, `r-${++n}`);
  const root = path.join(dir, ".agent-daemon");
  const cwd = path.join(dir, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
  fs.writeFileSync(path.join(cwd, "src", "a.mjs"), "x\n");
  const c = { root, cwd, project: "prj_AMEND", session: "s-1" };
  const { record } = submitPlan({ root, project: c.project, session: c.session, cwd, input: { title: "T", goal: "G", files: [{ path: "src/a.mjs", mode: "edit" }], checklist: ["one", "two", "three"], acceptance: ["ok"], risks: ["r"] } });
  const r = approvePlan({ root, project: c.project, session: c.session, prefix: planCode(root, record.hash) });
  assert.equal(r.ok, true);
  return { ...c, id: record.id, state: () => approvalState(readPlan(root, c.project, record.id), { root, project: c.project }), amend: (input) => amendPlan({ root, project: c.project, session: c.session, cwd, input }) };
}

test("the control: the approval holds on an untouched plan", () => {
  const p = approved();
  assert.equal(p.state().state, "approved");
});

test("ticks, reopening a step, a note and the risks leave the approval alone", () => {
  const p = approved();
  for (const input of [{ done: [1] }, { done: [2, 3] }, { reopen: [2] }, { note: "went fine" }, { risks: ["a new risk", "another"] }, { done: [1], note: "x", risks: [] }]) {
    const r = p.amend(input);
    assert.equal(r.hashChanged, false, JSON.stringify(input));
    assert.equal(p.state().state, "approved", JSON.stringify(input));
  }
  assert.deepEqual(readPlan(p.root, p.project, p.id).checklist.map((c) => c.done), [true, false, true]);
});

test("each hashed field voids the approval: title, goal, files, checklist text, acceptance", () => {
  for (const input of [{ title: "T2" }, { goal: "G2" }, { files: [{ path: "src/a.mjs", mode: "edit" }, { path: "src/c.mjs", mode: "new" }] }, { checklist: ["one", "two", "four"] }, { acceptance: ["ok", "more"] }]) {
    const p = approved();
    const r = p.amend(input);
    assert.equal(r.hashChanged, true, JSON.stringify(input));
    assert.equal(r.hadApproval, true);
    assert.equal(p.state().state, "none", `${JSON.stringify(input)}: the record no longer carries an approval`);
    assert.equal(readPlan(p.root, p.project, p.id).approval, null);
  }
});

test("an amend that writes the same hashed text again is not a change (the approval stays)", () => {
  const p = approved();
  const r = p.amend({ title: "T", goal: "G", acceptance: ["ok"], checklist: ["one", "two", "three"] });
  assert.equal(r.hashChanged, false);
  assert.equal(p.state().state, "approved");
});

test("a reworded step keeps the ticks of the steps that did not change", () => {
  const p = approved();
  p.amend({ done: [1, 3] });
  p.amend({ checklist: ["one", "TWO", "three"] });
  assert.deepEqual(readPlan(p.root, p.project, p.id).checklist.map((c) => `${c.text}:${c.done}`), ["one:true", "TWO:false", "three:true"]);
});

test("after a void, a new approval of the new version works, and the old hash no longer does", () => {
  const p = approved();
  const oldHash = readPlan(p.root, p.project, p.id).hash;
  p.amend({ goal: "G2" });
  assert.equal(approvePlan({ root: p.root, project: p.project, session: p.session, prefix: planCode(p.root, oldHash) }).ok, false, "the old hash is refused");
  const cur = readPlan(p.root, p.project, p.id);
  assert.equal(approvePlan({ root: p.root, project: p.project, session: p.session, prefix: planCode(p.root, cur.hash) }).ok, true);
  assert.equal(p.state().state, "approved");
});

test("a stale approval left in a record (a rewrite that kept it) reads as void, never as approved", () => {
  const p = approved();
  const keep = readPlan(p.root, p.project, p.id).approval;
  p.amend({ title: "changed" });
  // put the old approval back, as an agent rewriting the record might
  const cur = readPlan(p.root, p.project, p.id);
  const back = { ...cur, approval: keep };
  // (written through the store: it re-signs the record with the agent key, which is all an agent can do)
  writePlan(p.root, p.project, back);
  assert.equal(p.state().state, "void");
});

test("amend refuses a tick past the checklist, a note over 200 characters, an empty note, and a plan that does not exist", () => {
  const p = approved();
  assert.throws(() => p.amend({ done: [4] }), /no 4/);
  assert.throws(() => p.amend({ done: [0] }), /checklist numbers/);
  assert.throws(() => p.amend({ note: "x".repeat(201) }), /over 200/);
  assert.throws(() => p.amend({ note: "  " }), /empty/);
  const other = fs.mkdtempSync(path.join(TMP, "none-"));
  assert.throws(() => amendPlan({ root: other, project: "prj_NONE", session: "s", cwd: p.cwd, input: { note: "n" } }), /no plan to amend/);
  assert.equal(p.state().state, "approved", "refused amends changed nothing");
});
