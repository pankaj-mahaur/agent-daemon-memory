// PL3: plan.gate is sealed: warn and off loosen it (the user's own terminal), block tightens; the environment may only tighten; an unsigned file can't loosen it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gateFixture } from "../testkit/plan-gate.mjs";
import { loosensPackSetting, packSetting, packSettingsPath } from "../src/packs/settings.mjs";
import { setPackSettings } from "../src/packs/settings-write.mjs";
import { gateLevel } from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-gate-switch-");
after(F.cleanup);

test("warn and off need the code, block does not", () => {
  assert.equal(loosensPackSetting("plan.gate", "warn"), true);
  assert.equal(loosensPackSetting("plan.gate", "off"), true);
  assert.equal(loosensPackSetting("plan.gate", "block"), false);
  assert.equal(loosensPackSetting("plan.gate", "auto"), false);
});

test("the environment only tightens; an unsigned file does not loosen", () => {
  const c = F.fresh();
  assert.equal(packSetting("plan.gate", { env: c.env }), "auto");
  assert.equal(packSetting("plan.gate", { env: { ...c.env, AD_PLAN_GATE: "off" } }), "auto");
  assert.equal(packSetting("plan.gate", { env: { ...c.env, AD_PLAN_GATE: "block" } }), "block");
  const f = packSettingsPath({ env: c.env });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ "plan.gate": "off" }));
  assert.equal(packSetting("plan.gate", { env: c.env }), "auto");
});

test("an agent's set of warn without the user's proof is refused", () => {
  const c = F.fresh();
  let threw = false;
  try {
    const r = setPackSettings([["plan.gate", "warn"]], { env: { ...c.env, AD_TOOL_SHELL: "1" } });
    threw = JSON.stringify(r).includes("refus") || JSON.stringify(r).includes("code");
  } catch {
    threw = true;
  }
  assert.ok(threw);
  assert.equal(packSetting("plan.gate", { env: c.env }), "auto");
});

test("the levels", () => {
  assert.equal(gateLevel("auto", []), "nudge");
  assert.equal(gateLevel("auto", ["plan-only", "loop"]), "hard");
  assert.equal(gateLevel("block", []), "hard");
  assert.equal(gateLevel("warn", ["plan-only"]), "warn");
  assert.equal(gateLevel("off", ["plan-only"]), "off");
});
