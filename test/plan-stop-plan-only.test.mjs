// PL3: plan-only mode: the first product-code write with no approved plan asks (once, never a hard deny), and Stop blocks once when a threshold was crossed.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-stop-po-");
after(F.cleanup);

test("plan-only: the first product-code write asks once; a later write does not ask again", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  const x = c.write("src/a.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out.hookSpecificOutput.permissionDecision, "ask");
  assert.match(x.call.out.hookSpecificOutput.permissionDecisionReason, /no plan is approved yet/);
  const y = c.write("src/b.mjs");
  await G.planGuard(y);
  assert.equal(y.call.out, null);
});

test("plan-only in a mode where the host can't ask: a nudge line, never a deny", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  const x = c.write("src/a.mjs", { mode: "bypassPermissions" });
  await G.planGuard(x);
  assert.equal(x.call.out.hookSpecificOutput, undefined);
  assert.match(x.call.out.systemMessage, /^plan-only: /);
});

test("plan-only Stop: blocks when 6 files were written and no plan is approved", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  for (let i = 1; i <= 6; i++) await G.planGuard(c.write(`src/f${i}.mjs`));
  const r = await G.planStop(c.stop());
  assert.equal(r.decision, "block");
  assert.match(r.reason, /6 files so far/);
  assert.match(r.systemMessage, /once/);
});

test("plan-only Stop under the threshold, or with an approved plan: no block", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  await G.planGuard(c.write("src/a.mjs"));
  assert.equal(await G.planStop(c.stop()), null);
  const d = F.fresh({ modes: ["plan-only"] });
  const { approvePlan } = await import("../src/packs/plan/approve-hook.mjs");
  const { planCode } = await import("../src/packs/plan/approval.mjs");
  const rec = d.plan(["src/*.mjs"]);
  assert.equal(approvePlan({ root: d.root, project: d.project, session: d.session, prefix: planCode(d.root, rec.hash), needReview: false }).ok, true);
  for (let i = 1; i <= 6; i++) await G.planGuard(d.write(`src/f${i}.mjs`));
  assert.equal(await G.planStop(d.stop()), null);
});

test("gate=block blocks once in any mode", async () => {
  const c = F.fresh({ gate: "block" });
  for (let i = 1; i <= 6; i++) await G.planGuard(c.write(`src/f${i}.mjs`));
  assert.equal((await G.planStop(c.stop())).decision, "block");
});
