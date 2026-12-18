// PL3: outside plan-only, Stop prints nothing: it only records the line count for the next write-time nudge (no warning appears only at Stop).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-stop-quiet-");
after(F.cleanup);

test("auto, threshold crossed, no plan: Stop returns nothing", async () => {
  const c = F.fresh();
  for (let i = 1; i <= 8; i++) await G.planGuard(c.write(`src/f${i}.mjs`));
  assert.equal(await G.planStop(c.stop()), null);
});

test("auto, a session that never nudged: Stop returns nothing and records the line count it measured", () => {
  const g = G.readGate("/nonexistent", "s");
  const r = G.decideStop({ g, level: "nudge", approved: null, hasPlan: false, lines: 512, stopHookActive: false });
  assert.equal(r.block, null);
  assert.equal(r.gate.lines, 512);
  assert.match(G.decideWrite({ g: r.gate, written: ["src/x.mjs"], level: "nudge", approved: null, snoozed: false, typedForm: "/p" }).out.line, /512 changed lines/);
});

test("warn and off never ask or block (the levels the sealed setting gives)", () => {
  const g = { ...G.readGate("/nonexistent", "s"), paths: ["a/1.mjs", "a/2.mjs", "a/3.mjs", "a/4.mjs", "a/5.mjs", "a/6.mjs"] };
  for (const setting of ["warn", "off"]) {
    const level = G.gateLevel(setting, ["plan-only"]);
    assert.notEqual(G.decideWrite({ g, written: ["src/x.mjs"], level, approved: null, snoozed: false, typedForm: "/p" }).out?.kind, "ask", setting);
    assert.equal(G.decideStop({ g, level, approved: null, hasPlan: false, lines: null, stopHookActive: false }).block, null, setting);
  }
  assert.equal(G.decideWrite({ g: { ...g, paths: [] }, written: ["src/x.mjs"], level: "off", approved: null, snoozed: false, typedForm: "/p" }).out, null);
});
