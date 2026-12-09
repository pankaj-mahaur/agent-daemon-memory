// P0.2: the packs' switches (packs/settings.mjs, settings-write.mjs). Defaults per decisions D3, D4, D8. A loosening value counts only
// from a file sealed by this install (purpose pack-settings); a forged, unsigned or copied file reads as the default or tighter; the
// environment can only tighten. (The dialog-code path is in packs-settings-proof.test.mjs: it needs the armed seams.)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sealRecord, SEAL_PURPOSE } from "../src/security/user-seal.mjs";
import { sealAgent, AGENT_SEAL_PURPOSE } from "../src/security/agent-seal.mjs";
import { PACK_SETTING_DEFS, PACK_SETTING_KEYS, loosensPackSetting, packSetting, packSettingsFileNote, packSettingsPath, packSettingsView, readPackSettingsFile } from "../src/packs/settings.mjs";
import { setPackSetting } from "../src/packs/settings-write.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pset-")));
for (const k of ["AD_ROOT", "AD_TOOL_SHELL", ...Object.values(PACK_SETTING_DEFS).map((d) => d.env)]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
function fresh() {
  const root = path.join(TMP, `h-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { root, env: { AD_ROOT: root }, file: path.join(root, "packs", "settings.json") };
}
const put = (c, rec) => {
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  fs.writeFileSync(c.file, JSON.stringify(rec));
};
const sealed = (c, rec) => put(c, sealRecord(rec, SEAL_PURPOSE.packSettings, { root: c.root }));
const LOOSE = { "packs.enabled": "off", "plan.gate": "off", "evolve.log": "snippets", "evolve.research": "web" };

test("defaults: packs on, plan gate auto, handoff and map on, log on, research local (D3, D4, D8)", () => {
  const c = fresh();
  assert.deepEqual(Object.fromEntries(PACK_SETTING_KEYS.map((k) => [k, packSetting(k, c)])), {
    "packs.enabled": "on",
    "plan.gate": "auto",
    "handoff.draft": "on",
    "handoff.inject": "on",
    "map.inject": "on",
    "evolve.log": "on",
    "evolve.research": "local",
  });
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(fs.existsSync(c.file), false);
  assert.equal(fs.existsSync(path.join(c.root, "memory", "wrapup.key")), false, "a reader makes no key");
  assert.equal(packSettingsPath(c), c.file);
  assert.throws(() => packSetting("nope", c), /unknown pack setting/);
  assert.throws(() => packSetting("__proto__", c), /unknown pack setting/);
  for (const v of packSettingsView(c)) assert.deepEqual([v.source, v.value, v.optOut], ["default", v.default, "off"]);
});

test("which values loosen: warn/off on the gate, packs off, snippets, web; blocking and the privacy offs are free", () => {
  const yes = [["plan.gate", "warn"], ["plan.gate", "off"], ["packs.enabled", "off"], ["evolve.log", "snippets"], ["evolve.research", "web"]];
  const no = [["plan.gate", "block"], ["plan.gate", "auto"], ["handoff.draft", "off"], ["handoff.inject", "off"], ["map.inject", "off"], ["evolve.log", "off"], ["evolve.log", "on"], ["evolve.research", "off"], ["evolve.research", "local"], ["packs.enabled", "on"]];
  for (const [k, v] of yes) assert.equal(loosensPackSetting(k, v), true, `${k}=${v}`);
  for (const [k, v] of no) assert.equal(loosensPackSetting(k, v), false, `${k}=${v}`);
  assert.equal(loosensPackSetting("plan.gate", "bogus"), false);
  assert.equal(loosensPackSetting("nope", "off"), false);
});

test("a forged or unsigned file can't loosen anything: its loosening values read as the defaults, its tighter ones count", () => {
  const c = fresh();
  put(c, { ...LOOSE, "handoff.draft": "off", "plan.gate": "off" });
  assert.equal(packSetting("packs.enabled", c), "on");
  assert.equal(packSetting("plan.gate", c), "auto");
  assert.equal(packSetting("evolve.log", c), "on");
  assert.equal(packSetting("evolve.research", c), "local");
  assert.equal(packSetting("handoff.draft", c), "off", "off is tighter for a privacy switch: it counts");
  assert.equal(packSettingsFileNote(c), "unsigned");
  put(c, { "plan.gate": "block", "evolve.research": "off" });
  assert.equal(packSetting("plan.gate", c), "block");
  assert.equal(packSetting("evolve.research", c), "off");
  assert.equal(packSettingsFileNote(c), null, "a file that only tightens needs no note");
  // Garbage never throws.
  for (const raw of ["", "{", "[]", "null", '"x"', "123"]) {
    fs.writeFileSync(c.file, raw);
    assert.equal(packSetting("plan.gate", c), "auto", raw);
  }
});

test("a file sealed by this install counts in full; a bad seal does not", () => {
  const c = fresh();
  sealed(c, { "plan.gate": "warn", "evolve.log": "snippets", "evolve.research": "web", "packs.enabled": "off" });
  assert.deepEqual([packSetting("plan.gate", c), packSetting("evolve.log", c), packSetting("evolve.research", c), packSetting("packs.enabled", c)], ["warn", "snippets", "web", "off"]);
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(packSettingsView(c).find((v) => v.key === "plan.gate").source, "settings");
  // Edit after sealing.
  const rec = JSON.parse(fs.readFileSync(c.file, "utf8"));
  put(c, { ...rec, "plan.gate": "off" });
  assert.equal(packSetting("plan.gate", c), "auto");
  assert.equal(packSettingsFileNote(c), "bad-seal");
  // A value that is not one of the switch's values is ignored even when sealed.
  sealed(c, { "plan.gate": "banana", "evolve.research": "WEB " });
  assert.equal(packSetting("plan.gate", c), "auto");
  assert.equal(packSetting("evolve.research", c), "web", "case and spaces are normalised");
});

test("no other seal is a pack-settings seal: another purpose, another install, the agent signer", () => {
  const c = fresh();
  const other = fresh();
  const rec = { "plan.gate": "off", "packs.enabled": "off" };
  for (const purpose of Object.values(SEAL_PURPOSE).filter((p) => p !== SEAL_PURPOSE.packSettings)) {
    put(c, sealRecord(rec, purpose, { root: c.root }));
    assert.equal(packSetting("plan.gate", c), "auto", purpose);
  }
  put(c, sealRecord(rec, SEAL_PURPOSE.packSettings, { root: other.root })); // another install's key
  assert.equal(packSetting("plan.gate", c), "auto");
  for (const purpose of Object.values(AGENT_SEAL_PURPOSE)) {
    put(c, sealAgent(rec, purpose, { root: c.root }));
    assert.equal(packSetting("plan.gate", c), "auto", `agent ${purpose}`);
    assert.equal(packSetting("packs.enabled", c), "on");
  }
});

test("the environment can only tighten", () => {
  const c = fresh();
  const e = (extra) => ({ ...c.env, ...extra });
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "block" }) }), "block");
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "off" }) }), "auto");
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "warn" }) }), "auto");
  assert.equal(packSetting("packs.enabled", { env: e({ AD_PACKS_ENABLED: "off" }) }), "on");
  assert.equal(packSetting("handoff.draft", { env: e({ AD_HANDOFF_DRAFT: "off" }) }), "off");
  assert.equal(packSetting("handoff.inject", { env: e({ AD_HANDOFF_INJECT: "off" }) }), "off");
  assert.equal(packSetting("map.inject", { env: e({ AD_MAP_INJECT: "off" }) }), "off");
  assert.equal(packSetting("evolve.log", { env: e({ AD_EVOLVE_LOG: "snippets" }) }), "on");
  assert.equal(packSetting("evolve.log", { env: e({ AD_EVOLVE_LOG: "off" }) }), "off");
  assert.equal(packSetting("evolve.research", { env: e({ AD_EVOLVE_RESEARCH: "web" }) }), "local");
  assert.equal(packSetting("evolve.research", { env: e({ AD_EVOLVE_RESEARCH: "off" }) }), "off");
  assert.equal(packSetting("evolve.research", { env: e({ AD_EVOLVE_RESEARCH: "bogus" }) }), "local");
  // From a sealed loosened file, the env can pull back toward tight but not past what the file says.
  sealed(c, { "plan.gate": "warn", "evolve.research": "web" });
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "off" }) }), "warn");
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "auto" }) }), "auto");
  assert.equal(packSetting("plan.gate", { env: e({ AD_PLAN_GATE: "block" }) }), "block");
  assert.equal(packSetting("evolve.research", { env: e({ AD_EVOLVE_RESEARCH: "local" }) }), "local");
  assert.equal(packSettingsView({ env: e({ AD_PLAN_GATE: "block" }) }).find((v) => v.key === "plan.gate").source, "env");
});

test("tightening is free and seals; the write carries no forged value into the new record", () => {
  const c = fresh();
  put(c, { "plan.gate": "off", "evolve.log": "snippets" }); // forged
  assert.equal(setPackSetting("handoff.draft", "off", c), "off");
  const rec = JSON.parse(fs.readFileSync(c.file, "utf8"));
  assert.equal(rec["handoff.draft"], "off");
  assert.equal("plan.gate" in rec, false, "the forged loosening was not laundered into a sealed record");
  assert.equal("evolve.log" in rec, false);
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(setPackSetting("plan.gate", "block", c), "block");
  assert.equal(packSetting("plan.gate", c), "block");
  assert.equal(packSetting("handoff.draft", c), "off", "earlier tightening is kept");
  assert.equal(setPackSetting("plan.gate", "auto", c), "auto", "back to the default is free");
  assert.throws(() => setPackSetting("nope", "on", c), /unknown pack setting/);
  assert.throws(() => setPackSetting("plan.gate", "banana", c), /takes block, auto, warn, off/);
});

test("a loosening is refused without a terminal and the dialog code, and a refusal writes nothing", () => {
  const c = fresh();
  for (const [k, v] of Object.entries(LOOSE)) {
    assert.throws(() => setPackSetting(k, v, { ...c, interactive: false }), /user's decision/, k);
    assert.throws(() => setPackSetting(k, v, { ...c, interactive: true, proof: {} }), /user's decision/, `${k} with a proof nobody issued`);
    assert.throws(() => setPackSetting(k, v, { env: { ...c.env, AD_TOOL_SHELL: "1" }, interactive: true }), /user's decision/, `${k} from the agent's shell`);
  }
  assert.equal(fs.existsSync(c.file), false);
  assert.equal(fs.existsSync(path.join(c.root, "memory", "wrapup.key")), false, "a refusal makes no key");
});
