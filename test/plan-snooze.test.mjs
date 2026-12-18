// PL3: `plan snooze` (typed) silences the session's nudges, the drift nudge included.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
import { snoozeSession } from "../src/packs/plan/session.mjs";
const F = gateFixture("plan-snooze-");
after(F.cleanup);

test("snoozed: 8 files and no nudge; another session still nudges", async () => {
  const c = F.fresh();
  snoozeSession(c.root, c.session);
  for (let i = 1; i <= 8; i++) {
    const x = c.write(`src/f${i}.mjs`);
    await G.planGuard(x);
    assert.equal(x.call.out, null);
  }
  assert.equal(G.decideWrite({ g: G.readGate(c.root, "other"), written: ["tsconfig.json"], level: "nudge", approved: null, snoozed: false, typedForm: "/p" }).out.kind, "nudge");
  assert.equal(G.decideWrite({ g: G.readGate(c.root, "other"), written: ["tsconfig.json"], level: "nudge", approved: null, snoozed: true, typedForm: "/p" }).out, null);
  assert.equal(G.decideWrite({ g: G.readGate(c.root, "x"), written: ["web/a.mjs"], level: "nudge", approved: { files: [{ path: "src/a.mjs", mode: "edit" }] }, snoozed: true, typedForm: "/p" }).out, null, "drift too");
});
