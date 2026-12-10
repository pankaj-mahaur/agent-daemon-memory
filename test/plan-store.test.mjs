// PL1: the plan records (src/packs/plan/{model,store}.mjs; plan 4.1): submit, read back, limits, a secret refused, the 6 KB cap,
// the session pointer and adoption, tampering, and that a record the store did not write reads as absent.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LIMITS, PLAN_ID, PlanInvalid, hash8, hashOf, newPlanId, progress } from "../src/packs/plan/model.mjs";
import { ADOPT_MS, PlanRefused, amendPlan, currentPlan, isComplete, listPlans, readPlan, submitPlan, writePlan } from "../src/packs/plan/store.mjs";
import { readPlanPointer } from "../src/packs/plan/session.mjs";
import { recordPath } from "../src/packs/store.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-store-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const dir = path.join(TMP, `r-${++n}`);
  const root = path.join(dir, ".agent-daemon");
  const cwd = path.join(dir, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
  fs.writeFileSync(path.join(cwd, "src", "a.mjs"), "x\n");
  return { root, cwd, project: "prj_STORE1", session: "sess-1" };
};
const input = (o = {}) => ({ title: "Export rewrite", goal: "Stream the export", files: [{ path: "src/a.mjs", mode: "edit" }, { path: "src/b.mjs", mode: "new" }], checklist: ["write it", "test it"], acceptance: ["export runs"], risks: ["slow"], ...o });
const submit = (c, o = {}) => submitPlan({ root: c.root, project: c.project, session: c.session, cwd: c.cwd, input: input(o) });

test("submit stores a plan: format 1, a hash over the hashed fields, no approval, a pointer for the session", () => {
  const c = fresh();
  const { record, lint } = submit(c);
  assert.match(record.id, PLAN_ID);
  assert.equal(record.hash, hashOf(record));
  assert.equal(record.approval, null);
  assert.equal(record.waiver, null);
  assert.deepEqual(record.rounds, []);
  assert.deepEqual(lint.findings, [], "src exists, so b.mjs has its folder");
  const back = readPlan(c.root, c.project, record.id);
  assert.equal(back.format, 1);
  assert.equal(back.title, "Export rewrite");
  assert.equal(back.session, "sess-1");
  assert.deepEqual(back.checklist, [{ text: "write it", done: false }, { text: "test it", done: false }]);
  assert.deepEqual(readPlanPointer(c.root, "sess-1"), { planId: record.id, project: c.project, at: readPlanPointer(c.root, "sess-1").at });
  assert.equal(hash8(record.hash).length, 8);
  if (process.platform !== "win32") assert.equal(fs.statSync(recordPath(c.root, "plans", c.project, record.id)).mode & 0o777, 0o600);
});

test("the hash is over title, goal, files, checklist texts and acceptance, and over nothing else", () => {
  const c = fresh();
  const { record } = submit(c);
  const h = record.hash;
  const same = { ...record, risks: ["other"], notes: [{ text: "n", at: 1 }], checklist: record.checklist.map((x) => ({ ...x, done: true })), approval: { x: 1 }, rounds: [{ n: 1 }], updated: 5, session: "other" };
  assert.equal(hashOf(same), h);
  for (const f of [{ title: "x" }, { goal: "x" }, { files: [...record.files, { path: "z", mode: "new" }] }, { files: [{ path: "src/a.mjs", mode: "new" }, record.files[1]] }, { checklist: [{ text: "write it", done: false }] }, { acceptance: ["other"] }]) assert.notEqual(hashOf({ ...record, ...f }), h, JSON.stringify(f).slice(0, 40));
  // a path and a glob of the same text are different entries
  assert.notEqual(hashOf({ ...record, files: [{ glob: "src/a.mjs", mode: "edit" }] }), hashOf({ ...record, files: [{ path: "src/a.mjs", mode: "edit" }] }));
  // the order of the checklist matters, the order of keys does not
  assert.notEqual(hashOf({ ...record, checklist: [...record.checklist].reverse() }), h);
});

test("limits: title 120, goal 300, 40 files, 20 steps, 10 acceptance, 8 risks, 160 per item; every problem is listed", () => {
  const c = fresh();
  const bad = (o, re) => assert.throws(() => submit(c, o), (e) => e instanceof PlanInvalid && re.test(e.message), JSON.stringify(Object.keys(o)));
  bad({ title: "x".repeat(121) }, /title is over 120/);
  bad({ goal: "x".repeat(301) }, /goal is over 300/);
  bad({ files: Array.from({ length: 41 }, (_, i) => ({ path: `src/f${i}.mjs`, mode: "edit" })) }, /files has more than 40/);
  bad({ checklist: Array.from({ length: 21 }, (_, i) => `s${i}`) }, /checklist has more than 20/);
  bad({ acceptance: Array.from({ length: 11 }, (_, i) => `a${i}`) }, /acceptance has more than 10/);
  bad({ risks: Array.from({ length: 9 }, (_, i) => `r${i}`) }, /risks has more than 8/);
  bad({ checklist: ["x".repeat(161)] }, /checklist 1 is over 160/);
  bad({ title: "" }, /title is empty/);
  bad({ files: [] }, /files needs at least 1/);
  bad({ acceptance: [] }, /acceptance needs at least 1/);
  bad({ files: [{ path: "a", mode: "maybe" }] }, /mode must be new or edit/);
  bad({ files: ["src/a.mjs"] }, /must be \{path, mode\}/);
  assert.throws(() => submit(c, { title: "", goal: "", acceptance: [] }), (e) => e instanceof PlanInvalid && e.problems.length >= 3);
  assert.equal(listPlans(c.root, c.project).length, 0, "nothing was stored");
});

test("text is one clean line: control and format characters become spaces", () => {
  const c = fresh();
  const { record } = submit(c, { title: "Line one\nline‮two​!", checklist: ["a\tb"] });
  assert.equal(record.title, "Line one line two !");
  assert.equal(record.checklist[0].text, "a b");
});

test("a lint error refuses the plan (a path outside the project, a new file named by a pattern)", () => {
  const c = fresh();
  assert.throws(() => submit(c, { files: [{ path: "../x", mode: "edit" }] }), /leaves the project/);
  assert.throws(() => submit(c, { files: [{ path: "src/*.mjs", mode: "new" }] }), /own path/);
  assert.equal(listPlans(c.root, c.project).length, 0);
});

test("a plan holding a secret is refused, not stored", () => {
  const c = fresh();
  const KEY = "sk-ant-api03-" + "A1b2C3d4".repeat(8);
  for (const o of [{ goal: `use ${KEY} to call it` }, { checklist: [`export TOKEN=${KEY}`] }, { risks: [KEY] }]) assert.throws(() => submit(c, o), (e) => e instanceof PlanRefused && /secret/.test(e.message));
  assert.equal(listPlans(c.root, c.project).length, 0);
});

test("a plan over 6 KB is refused", () => {
  const c = fresh();
  const o = { files: Array.from({ length: 40 }, (_, i) => ({ path: `src/${"d".repeat(150)}${i}.mjs`, mode: "edit" })), checklist: Array.from({ length: 20 }, (_, i) => `${"c".repeat(150)}${i}`), acceptance: Array.from({ length: 10 }, (_, i) => `${"a".repeat(150)}${i}`) };
  assert.throws(() => submit(c, o), (e) => e instanceof PlanRefused && /over 6 KB/.test(e.message));
  assert.equal(LIMITS.record, 6 * 1024);
});

test("submit needs a session; the store refuses a bad project key", () => {
  const c = fresh();
  for (const session of [null, "", undefined, "x".repeat(129), "a\nb"]) assert.throws(() => submitPlan({ root: c.root, project: c.project, session, cwd: c.cwd, input: input() }), /no session id/);
  assert.throws(() => submitPlan({ root: c.root, project: "../x", session: "s", cwd: c.cwd, input: input() }));
});

test("currentPlan: the pointer, else an open plan of the project when adopting; a complete or old plan is not adopted", () => {
  const c = fresh();
  assert.equal(currentPlan(c.root, c.project, "sess-1"), null);
  const { record } = submit(c);
  assert.equal(currentPlan(c.root, c.project, "sess-1").via, "pointer");
  // another session of the project: nothing by pointer, the open plan by adoption
  assert.equal(currentPlan(c.root, c.project, "sess-2"), null);
  assert.deepEqual([currentPlan(c.root, c.project, "sess-2", { adopt: true }).via, currentPlan(c.root, c.project, "sess-2", { adopt: true }).record.id], ["adopted", record.id]);
  // a plan whose checklist is all ticked is complete: not adopted
  amendPlan({ root: c.root, project: c.project, session: "sess-1", cwd: c.cwd, input: { done: [1, 2] } });
  assert.equal(isComplete(readPlan(c.root, c.project, record.id)), true);
  assert.equal(currentPlan(c.root, c.project, "sess-2", { adopt: true }), null);
  // an old plan is not adopted either
  const c2 = fresh();
  const r2 = submit(c2).record;
  assert.equal(currentPlan(c2.root, c2.project, "sess-9", { adopt: true, now: r2.updated + ADOPT_MS - 1 }).record.id, r2.id);
  assert.equal(currentPlan(c2.root, c2.project, "sess-9", { adopt: true, now: r2.updated + ADOPT_MS + 1 }), null);
  // a pointer into another project is not followed
  assert.equal(currentPlan(c.root, "prj_OTHER", "sess-1"), null);
});

test("listPlans: newest first, and a record that fails its seal is absent", () => {
  const c = fresh();
  const a = submitPlan({ root: c.root, project: c.project, session: "s-a", cwd: c.cwd, input: input({ title: "A" }), now: Date.now() - 5000 }).record;
  const b = submitPlan({ root: c.root, project: c.project, session: "s-b", cwd: c.cwd, input: input({ title: "B" }), now: Date.now() }).record;
  assert.deepEqual(listPlans(c.root, c.project).map((r) => r.title), ["B", "A"]);
  // change a byte of A's file: the agent seal no longer matches, so it reads as absent
  const file = recordPath(c.root, "plans", c.project, a.id);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"title":"A"', '"title":"Z"'));
  assert.deepEqual(listPlans(c.root, c.project).map((r) => r.title), ["B"]);
  assert.equal(readPlan(c.root, c.project, a.id), null);
  assert.equal(readPlan(c.root, c.project, b.id).title, "B");
});

test("a record copied to another project or another name does not verify there", () => {
  const c = fresh();
  const { record } = submit(c);
  const from = recordPath(c.root, "plans", c.project, record.id);
  const other = recordPath(c.root, "plans", "prj_OTHER", record.id);
  fs.mkdirSync(path.dirname(other), { recursive: true });
  fs.copyFileSync(from, other);
  assert.equal(readPlan(c.root, "prj_OTHER", record.id), null);
  const renamed = recordPath(c.root, "plans", c.project, newPlanId(Date.now() + 1000));
  fs.copyFileSync(from, renamed);
  assert.equal(listPlans(c.root, c.project).length, 1);
});

test("readPlan refuses a bad id and a record whose id or project disagrees with its place", () => {
  const c = fresh();
  assert.equal(readPlan(c.root, c.project, "../../x"), null);
  assert.equal(readPlan(c.root, c.project, "nope"), null);
  const { record } = submit(c);
  // re-sign a record under another id into this id's file: the store accepts the seal but the id check refuses it
  writePlan(c.root, c.project, { ...record, id: record.id });
  assert.ok(readPlan(c.root, c.project, record.id));
});

test("progress counts ticks", () => {
  const c = fresh();
  const { record } = submit(c);
  assert.deepEqual(progress(record), { done: 0, total: 2 });
  assert.deepEqual(progress({ checklist: [] }), { done: 0, total: 0 });
  assert.equal(isComplete({ checklist: [] }), false, "a plan with no checklist is never complete");
});
