// PL2: in plan-only mode on Claude Code an approval needs a review round of the plan's CURRENT version, or the user's typed waiver
// (`approve <code> no-review`), which is recorded both in the user-sealed approval and as the record's waiver.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { amendPlan, readPlan } from "../src/packs/plan/store.mjs";
import { approvalState, planCode } from "../src/packs/plan/approval.mjs";
import { approvePlan, planOnly } from "../src/packs/plan/approve-hook.mjs";
import { approveCode, approveRequest, parsePlanCommand } from "../src/packs/plan/command.mjs";
import { recordRound } from "../src/packs/plan/review.mjs";
import { hashOf } from "../src/packs/plan/model.mjs";
import { writeMode } from "../src/hooks/work-mode.mjs";
import { fileOf } from "../src/work-mode-core.mjs";
import { planFixture } from "../testkit/plan-fixture.mjs";

const F = planFixture("plan-only-");
after(F.cleanup);
const code = (c, id) => planCode(c.root, hashOf(readPlan(c.root, c.project, id)));
const approve = (c, id, o = {}) => approvePlan({ root: c.root, project: c.project, session: c.session, prefix: code(c, id), needReview: true, ...o });

test("the waiver parses only as `approve <code> no-review`; the plain approve is unchanged", () => {
  const r = (t) => approveRequest(parsePlanCommand(`/agent-daemon-memory:plan ${t}`, "claude"));
  assert.deepEqual(r("approve abcde-12345"), { code: "abcde12345", waiver: false });
  assert.deepEqual(r("approve abcde-12345 no-review"), { code: "abcde12345", waiver: true });
  assert.deepEqual(r("approve abcde-12345 NO-REVIEW"), { code: "abcde12345", waiver: true });
  for (const bad of ["approve no-review", "approve abcde-12345 no-review x", "approve abcde-12345 skip", "approve no-review abcde-12345"]) assert.equal(r(bad), null, bad);
  assert.equal(approveCode(parsePlanCommand("/agent-daemon-memory:plan approve abcde-12345 no-review", "claude")), null);
});

test("plan-only: no round, no waiver → refused (needs-review); nothing is written", () => {
  const c = F.fresh();
  const p = F.plan(c);
  const r = approve(c, p.id);
  assert.equal(r.ok, false);
  assert.equal(r.why, "needs-review");
  assert.equal(readPlan(c.root, c.project, p.id).approval, null);
});

test("plan-only: a round of this version approves", () => {
  const c = F.fresh();
  const p = F.plan(c);
  recordRound({ root: c.root, project: c.project, session: c.session, findings: [] });
  assert.equal(approve(c, p.id).ok, true);
  const back = readPlan(c.root, c.project, p.id);
  assert.equal(approvalState(back, { root: c.root, project: c.project }).state, "approved");
  assert.equal(back.waiver, null);
  assert.equal(Object.hasOwn(back.approval, "waived"), false);
});

test("plan-only: a round of an earlier version does not; the typed waiver does, and is recorded", () => {
  const c = F.fresh();
  const p = F.plan(c);
  recordRound({ root: c.root, project: c.project, session: c.session, findings: [] });
  amendPlan({ root: c.root, project: c.project, session: c.session, input: { title: "Export v2" } });
  assert.equal(approve(c, p.id).why, "needs-review");
  const r = approve(c, p.id, { waiver: true, now: 42 });
  assert.equal(r.ok, true);
  const back = readPlan(c.root, c.project, p.id);
  assert.deepEqual(back.waiver, { by: "user", at: 42 });
  assert.equal(back.approval.waived, true);
  assert.equal(approvalState(back, { root: c.root, project: c.project }).state, "approved", "the waived field is inside the user seal");
});

test("outside plan-only no round is needed", () => {
  const c = F.fresh();
  const p = F.plan(c);
  assert.equal(approve(c, p.id, { needReview: false }).ok, true);
});

test("planOnly reads the session's mode: plan-only yes, none or another mode no, a corrupt record yes (fail safe)", () => {
  const c = F.fresh();
  assert.equal(planOnly("s-none", c.root), false);
  writeMode("s-po", ["plan-only"], "user", { root: c.root });
  assert.equal(planOnly("s-po", c.root), true);
  writeMode("s-loop", ["loop"], "user", { root: c.root });
  assert.equal(planOnly("s-loop", c.root), false);
  writeMode("s-bad", ["loop"], "user", { root: c.root });
  fs.writeFileSync(fileOf("s-bad", c.root), "{not json");
  assert.equal(planOnly("s-bad", c.root), true);
});
