// PL2: review rounds (src/packs/plan/review.mjs). At most 2 per plan, a round matches only the version it reviewed, and after round 2
// with a blocking finding the open findings are the plan's risks and the work goes on.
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

test("round 1 with a blocking finding: revise; round 2 still blocking: the findings join the risks; round 3 refused, and says to carry on", () => {
  const c = F.fresh();
  F.plan(c);
  assert.equal(rec(c, HIGH, 1).outcome, "revise");
  const r2 = rec(c, HIGH, 2);
  assert.equal(r2.round.n, 2);
  assert.equal(r2.outcome, "risks");
  assert.deepEqual(r2.risks, { added: 1, left: 0 });
  assert.deepEqual(readPlan(c.root, c.project, r2.record.id).risks, ["open high review finding: src/b.mjs calls this and is not in the list"]);
  assert.equal(reviewState(r2.record, { root: c.root, project: c.project }).matching.length, 2, "the risks are outside the hash: the round still matches");
  assert.throws(() => rec(c, [], 3), /round 3 refused.*Carry on/);
  assert.equal(readPlan(c.root, c.project, r2.record.id).rounds.length, MAX_ROUNDS);
});

test("no blocking finding is clean; a resolved high or a medium does not block", () => {
  const c = F.fresh();
  F.plan(c);
  assert.equal(rec(c, [], 1).outcome, "clean");
  assert.equal(outcomeOf({ n: 1, findings: [{ lens: "tech", sev: "high", text: "x", resolved: true }, { lens: "product", sev: "medium", text: "y" }] }), "clean");
  assert.equal(outcomeOf({ n: 2, findings: [{ lens: "product", sev: "critical", text: "x" }] }), "risks");
});

test("the open findings join the risks most serious first, inside the plan's own limits; what does not fit is counted", () => {
  const c = F.fresh();
  F.plan(c, { risks: ["r1", "r2", "r3", "r4", "r5", "r6"] });
  rec(c, HIGH, 1);
  const f = (sev, text, o = {}) => ({ lens: "tech", sev, text, ...o });
  const r = rec(c, [f("high", "h1"), f("critical", "c1"), f("medium", "m1"), f("high", "fixed", { resolved: true }), f("high", "h2")], 2);
  assert.deepEqual(r.risks, { added: 2, left: 1 });
  assert.deepEqual(r.record.risks.slice(6), ["open critical review finding: c1", "open high review finding: h1"]);
  // the plan can still be amended afterwards (it stayed under its size cap)
  assert.doesNotThrow(() => amendPlan({ root: c.root, project: c.project, session: c.session, input: { done: [1] }, now: 5 }));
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
