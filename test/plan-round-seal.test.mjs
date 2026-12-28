// PL2: a review round carries its own agent seal (purpose plan-round) bound to the plan's place. A round with a forged or other-purpose
// seal, one copied from another plan, or one edited after it was recorded does not count.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { AGENT_SEAL_PURPOSE, sealAgent } from "../src/security/agent-seal.mjs";
import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "../src/security/user-seal.mjs";
import { readPlan, writePlan } from "../src/packs/plan/store.mjs";
import { recordRound, reviewState, roundBind, verifiedRounds } from "../src/packs/plan/review.mjs";
import { hashOf } from "../src/packs/plan/model.mjs";
import { planFixture } from "../testkit/plan-fixture.mjs";

const F = planFixture("plan-round-seal-");
after(F.cleanup);

test("a recorded round verifies with the agent seal, purpose plan-round, bound to the plan", () => {
  const c = F.fresh();
  const p = F.plan(c);
  const r = recordRound({ root: c.root, project: c.project, session: c.session, findings: [], now: 1 });
  assert.match(r.round.mac, /^[0-9a-f]{64}$/);
  const back = readPlan(c.root, c.project, p.id);
  assert.equal(verifiedRounds(back, { root: c.root, project: c.project }).length, 1);
  assert.equal(reviewState(back, { root: c.root, project: c.project }).matching.length, 1);
});

test("forged, other-purpose, user-sealed, other-plan and edited rounds do not count", () => {
  const c = F.fresh();
  const p = F.plan(c);
  const body = { n: 1, planHash: hashOf(p), findings: [], at: 1 };
  ensureSealKey(c.root);
  const cases = {
    forged: { ...body, mac: "0".repeat(64) },
    "other purpose": sealAgent(body, AGENT_SEAL_PURPOSE.planRecord, { root: c.root, bind: roundBind(c.project, p.id) }),
    "the user's key": sealRecord(body, SEAL_PURPOSE.packSettings, { root: c.root }),
    "another plan": sealAgent(body, AGENT_SEAL_PURPOSE.planRound, { root: c.root, bind: roundBind(c.project, "p-000000000-00000") }),
    edited: { ...sealAgent({ ...body, findings: [{ lens: "tech", sev: "high", text: "x", resolved: false }] }, AGENT_SEAL_PURPOSE.planRound, { root: c.root, bind: roundBind(c.project, p.id) }), findings: [] },
  };
  for (const [name, round] of Object.entries(cases)) {
    writePlan(c.root, c.project, { ...readPlan(c.root, c.project, p.id), rounds: [round] });
    const back = readPlan(c.root, c.project, p.id);
    assert.equal(reviewState(back, { root: c.root, project: c.project }).matching.length, 0, name);
  }
});

test("an unverified round still counts toward the cap of 2 (a forged one cannot reopen the review)", () => {
  const c = F.fresh();
  const p = F.plan(c);
  writePlan(c.root, c.project, { ...readPlan(c.root, c.project, p.id), rounds: [{ n: 1, mac: "x" }, { n: 2, mac: "y" }] });
  assert.throws(() => recordRound({ root: c.root, project: c.project, session: c.session, findings: [] }), /round 3 refused/);
});
