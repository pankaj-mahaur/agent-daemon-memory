// PL2: review rounds (src/packs/plan/review.mjs). At most 2 per plan, a round matches only the version it reviewed, and after round 2
// with a blocking finding the outcome is escalated.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { amendPlan, readPlan } from "../src/packs/plan/store.mjs";
import { MAX_ROUNDS, cleanFindings, outcomeOf, recordRound, reviewLine, reviewState } from "../src/packs/plan/review.mjs";
import { PlanInvalid } from "../src/packs/plan/model.mjs";
import { planFixture } from "../testkit/plan-fixture.mjs";

const F = planFixture("plan-review-");
after(F.cleanup);
const HIGH = [{ lens: "tech", sev: "high", text: "src/b.mjs calls this and is not in the list" }];
const rec = (c, findings, now) => recordRound({ root: c.root, project: c.project, session: c.session, findings, now });

test("round 1 with a blocking finding: revise; round 2 still blocking: escalated; round 3 refused", () => {
  const c = F.fresh();
  F.plan(c);
  assert.equal(rec(c, HIGH, 1).outcome, "revise");
  const r2 = rec(c, HIGH, 2);
  assert.equal(r2.round.n, 2);
  assert.equal(r2.outcome, "escalated");
  assert.throws(() => rec(c, [], 3), /round 3 refused/);
  assert.equal(readPlan(c.root, c.project, r2.record.id).rounds.length, MAX_ROUNDS);
});

test("no blocking finding is clean; a resolved high or a medium does not block", () => {
  const c = F.fresh();
  F.plan(c);
  assert.equal(rec(c, [], 1).outcome, "clean");
  assert.equal(outcomeOf({ n: 1, findings: [{ lens: "tech", sev: "high", text: "x", resolved: true }, { lens: "product", sev: "medium", text: "y" }] }), "clean");
  assert.equal(outcomeOf({ n: 2, findings: [{ lens: "product", sev: "critical", text: "x" }] }), "escalated");
});

test("an edited plan voids the round match; a tick does not", () => {
  const c = F.fresh();
  const p = F.plan(c);
  rec(c, [], 1);
  const st = () => reviewState(readPlan(c.root, c.project, p.id), { root: c.root, project: c.project });
  assert.equal(st().matching.length, 1);
  amendPlan({ root: c.root, project: c.project, session: c.session, input: { done: [1] }, now: 5 });
  assert.equal(st().matching.length, 1, "a tick is not a new version");
  amendPlan({ root: c.root, project: c.project, session: c.session, input: { goal: "another goal" }, now: 6 });
  assert.equal(st().matching.length, 0);
  assert.equal(st().outcome, "stale");
  assert.match(reviewLine(st()), /no round matches this version/);
});

test("findings are checked: lens, severity, length, at most 8 per lens, no secrets", () => {
  const bad = (f) => assert.throws(() => cleanFindings(f), PlanInvalid);
  bad("x");
  bad([{ lens: "ux", sev: "high", text: "a" }]);
  bad([{ lens: "tech", sev: "urgent", text: "a" }]);
  bad([{ lens: "tech", sev: "low", text: "" }]);
  bad([{ lens: "tech", sev: "low", text: "a".repeat(241) }]);
  bad(Array.from({ length: 9 }, (_, i) => ({ lens: "tech", sev: "low", text: `t${i}` })));
  bad([{ lens: "tech", sev: "low", text: "token ghp_Zx8kQ2mN7vR4tY1uP9sL3wE6aB5cD0fGhJkL" }]);
  const ok = cleanFindings([...Array.from({ length: 8 }, (_, i) => ({ lens: "tech", sev: "low", text: `t${i}` })), { lens: "product", sev: "high", text: "line\nbreak" }]);
  assert.equal(ok.length, 9);
  assert.equal(ok[8].text, "line break");
  assert.equal(ok[8].resolved, false);
});

test("no session or no plan: refused", () => {
  const c = F.fresh();
  assert.throws(() => recordRound({ root: c.root, project: c.project, session: "", findings: [] }), /no session id/);
  assert.throws(() => rec(c, []), /no plan to review/);
});
