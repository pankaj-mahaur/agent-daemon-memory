// PL3: the plan-only Stop block is asked once per session, and never inside stop_hook_active.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-stop-once-");
after(F.cleanup);
const crossed = async (c) => {
  for (let i = 1; i <= 6; i++) await G.planGuard(c.write(`src/f${i}.mjs`));
};

test("a second Stop in the same session does not block again", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  await crossed(c);
  assert.equal((await G.planStop(c.stop())).decision, "block");
  assert.equal(await G.planStop(c.stop()), null);
});

test("inside stop_hook_active it never blocks (and a later Stop still may)", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  await crossed(c);
  assert.equal(await G.planStop(c.stop({ active: true })), null);
  assert.equal((await G.planStop(c.stop())).decision, "block");
});

test("decideStop: the pure rule", () => {
  const g = { paths: ["a/1.mjs", "a/2.mjs", "a/3.mjs", "a/4.mjs", "a/5.mjs", "a/6.mjs"], nudged: false, drift: false, asked: false, blocked: false, lines: null, countedAs: null };
  assert.ok(G.decideStop({ g, level: "hard", approved: null, hasPlan: false, lines: null, stopHookActive: false }).block);
  assert.equal(G.decideStop({ g: { ...g, blocked: true }, level: "hard", approved: null, hasPlan: false, lines: null, stopHookActive: false }).block, null);
  assert.equal(G.decideStop({ g, level: "hard", approved: null, hasPlan: false, lines: null, stopHookActive: true }).block, null);
  assert.equal(G.decideStop({ g, level: "nudge", approved: null, hasPlan: false, lines: null, stopHookActive: false }).block, null);
  assert.equal(G.decideStop({ g, level: "warn", approved: null, hasPlan: false, lines: null, stopHookActive: false }).block, null);
});
