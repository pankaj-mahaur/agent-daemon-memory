// PL3: a session that was nudged and ends with no plan counts as one ignored nudge; 3 and `packs status` offers to turn the gate off; a plan resets it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-ignore-");
after(F.cleanup);
const nudgedSession = async (c, session) => {
  const s = { ...c, session };
  for (let i = 1; i <= 6; i++) {
    const x = c.write(`src/f${i}.mjs`);
    x.call.input.session_id = session;
    await G.planGuard(x);
  }
  const st = c.stop();
  st.input.session_id = session;
  await G.planStop(st);
  await G.planStop(st);
  return s;
};

test("3 nudged sessions without a plan: count 3 (a second Stop in one session counts once); a session with a plan resets", async () => {
  const c = F.fresh();
  for (const s of ["a", "b", "c"]) await nudgedSession(c, s);
  assert.equal(G.ignoredCount(c.root, c.project), 3);
  c.plan(["src/*.mjs"]);
  const st = c.stop();
  await G.planStop(st);
  assert.equal(G.ignoredCount(c.root, c.project), 0);
});

test("packs status offers to turn the gate off from 3 on", () => {
  assert.equal(G.ignoredOffer(2), "");
  assert.match(G.ignoredOffer(3), /plan nudge was ignored in the last 3 sessions.*plan\.gate=off/);
});
