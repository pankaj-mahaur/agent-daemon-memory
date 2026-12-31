// P0.2: the packs' switches (packs/settings.mjs, settings-write.mjs). Defaults per decisions D3, D4, D8. A loosening value counts only
// from a file sealed by this install (purpose pack-settings); a forged, unsigned or copied file reads as the default or tighter; the
// environment can only tighten. (The user's own path is in packs-settings-proof.test.mjs: it needs the armed seams.)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sealRecord as sealWithKey, ensureSealKey, SEAL_PURPOSE } from "../src/security/user-seal.mjs";
// (sealRecord never makes a key: the user-only paths and setup do. A test that plays the user makes it first.)
const sealRecord = (rec, purpose, o) => (ensureSealKey(o.root), sealWithKey(rec, purpose, o));
import { sealAgent, AGENT_SEAL_PURPOSE } from "../src/security/agent-seal.mjs";
import { PACK_SETTING_DEFS, PACK_SETTING_KEYS, loosensPackSetting, packSetting, packSettingSet, readPackHwm, packSettingsFileNote, packSettingsPath, packSettingsView, readPackSettingsFile } from "../src/packs/settings.mjs";
import { setPackSetting } from "../src/packs/settings-write.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pset-")));
for (const k of ["AD_ROOT", "AD_TOOL_SHELL", ...Object.values(PACK_SETTING_DEFS).map((d) => d.env)]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
function fresh() {
  const root = path.join(TMP, `h-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { root, env: { AD_ROOT: root }, file: path.join(root, "memory", "pack-settings.json"), epochFile: path.join(root, "hooks", "pack-settings-epoch.json") };
}
const put = (c, rec) => {
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  fs.writeFileSync(c.file, JSON.stringify(rec));
};
const putEpoch = (c, epoch) => {
  fs.mkdirSync(path.dirname(c.epochFile), { recursive: true });
  fs.writeFileSync(c.epochFile, JSON.stringify(sealRecord({ v: 1, epoch }, SEAL_PURPOSE.packSettingsEpoch, { root: c.root })));
};
/** The file as a good write leaves it: sealed, carrying the epoch the sealed counter holds. */
const sealed = (c, rec, epoch = 1) => {
  putEpoch(c, epoch);
  put(c, sealRecord({ ...rec, epoch, hwm: epoch }, SEAL_PURPOSE.packSettings, { root: c.root }));
};
const LOOSE = { "packs.enabled": "off", "evolve.log": "snippets", "evolve.research": "web" };

test("defaults: packs on, handoff and map on, log on, research local (D3, D4, D8)", () => {
  const c = fresh();
  assert.deepEqual(Object.fromEntries(PACK_SETTING_KEYS.map((k) => [k, packSetting(k, c)])), {
    "packs.enabled": "on",
    "handoff.draft": "on",
    "handoff.inject": "on",
    "map.inject": "on",
    "evolve.log": "on",
    "evolve.research": "local", "catalog.serve": "off", "guide.inject": "on", "guide.files": "on", "guide.moments": "on", "guide.tools": "on",
  });
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(fs.existsSync(c.file), false);
  assert.equal(fs.existsSync(path.join(c.root, "memory", "wrapup.key")), false, "a reader makes no key");
  assert.equal(packSettingsPath(c), c.file);
  assert.throws(() => packSetting("nope", c), /unknown pack setting/);
  assert.throws(() => packSetting("__proto__", c), /unknown pack setting/);
  for (const v of packSettingsView(c)) assert.deepEqual([v.source, v.value, v.optOut], ["default", v.default, "off"]);
});

test("which values loosen: packs off, snippets, web; the privacy offs are free", () => {
  const yes = [["packs.enabled", "off"], ["evolve.log", "snippets"], ["evolve.research", "web"]];
  const no = [["handoff.draft", "off"], ["handoff.inject", "off"], ["map.inject", "off"], ["evolve.log", "off"], ["evolve.log", "on"], ["evolve.research", "off"], ["evolve.research", "local"], ["packs.enabled", "on"]];
  for (const [k, v] of yes) assert.equal(loosensPackSetting(k, v), true, `${k}=${v}`);
  for (const [k, v] of no) assert.equal(loosensPackSetting(k, v), false, `${k}=${v}`);
  assert.equal(loosensPackSetting("evolve.log", "bogus"), false);
  assert.equal(loosensPackSetting("nope", "off"), false);
});

test("what the user set, told apart from the default: an off that nobody chose is null", () => {
  const c = fresh();
  const set = (env = {}) => packSettingSet("catalog.serve", { env: { ...c.env, ...env } });
  assert.equal(set(), null);
  assert.equal(set({ AD_CATALOG_SERVE: "off" }), "off");
  assert.equal(set({ AD_CATALOG_SERVE: "on" }), null, "the environment can't loosen, so its on is nobody's choice");
  put(c, { "catalog.serve": "on" });
  assert.equal(set(), null, "an unsealed on doesn't count");
  put(c, { "catalog.serve": "off" });
  assert.equal(set(), "off");
  assert.equal(set({ AD_CATALOG_SERVE: "on" }), "off");
  sealed(c, { "catalog.serve": "on" });
  assert.equal(set(), "on");
  assert.equal(set({ AD_CATALOG_SERVE: "off" }), "off", "the environment tightens");
  assert.throws(() => packSettingSet("nope", c), /unknown pack setting/);
});

test("a forged or unsigned file can't loosen anything: its loosening values read as the defaults, its tighter ones count", () => {
  const c = fresh();
  put(c, { ...LOOSE, "handoff.draft": "off" });
  assert.equal(packSetting("packs.enabled", c), "on");
  assert.equal(packSetting("evolve.log", c), "on");
  assert.equal(packSetting("evolve.research", c), "local");
  assert.equal(packSetting("handoff.draft", c), "off", "off is tighter for a privacy switch: it counts");
  assert.equal(packSettingsFileNote(c), "unsigned");
  put(c, { "evolve.log": "off", "evolve.research": "off" });
  assert.equal(packSetting("evolve.log", c), "off");
  assert.equal(packSetting("evolve.research", c), "off");
  assert.equal(packSettingsFileNote(c), null, "a file that only tightens needs no note");
  // Garbage never throws.
  for (const raw of ["", "{", "[]", "null", '"x"', "123"]) {
    fs.writeFileSync(c.file, raw);
    assert.equal(packSetting("evolve.log", c), "on", raw);
  }
});

test("a file sealed by this install counts in full; a bad seal does not", () => {
  const c = fresh();
  sealed(c, { "evolve.log": "snippets", "evolve.research": "web", "packs.enabled": "off" });
  assert.deepEqual([packSetting("evolve.log", c), packSetting("evolve.research", c), packSetting("packs.enabled", c)], ["snippets", "web", "off"]);
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(packSettingsView(c).find((v) => v.key === "evolve.log").source, "settings");
  // Edit after sealing.
  const rec = JSON.parse(fs.readFileSync(c.file, "utf8"));
  put(c, { ...rec, note: "edited" });
  assert.equal(packSetting("evolve.log", c), "on");
  assert.equal(packSettingsFileNote(c), "bad-seal");
  // A value that is not one of the switch's values is ignored even when sealed.
  sealed(c, { "evolve.log": "banana", "evolve.research": "WEB " });
  assert.equal(packSetting("evolve.log", c), "on");
  assert.equal(packSetting("evolve.research", c), "web", "case and spaces are normalised");
});

test("no other seal is a pack-settings seal: another purpose, another install, the agent signer", () => {
  const c = fresh();
  const other = fresh();
  const rec = { "evolve.log": "snippets", "packs.enabled": "off" };
  for (const purpose of Object.values(SEAL_PURPOSE).filter((p) => p !== SEAL_PURPOSE.packSettings)) {
    put(c, sealRecord(rec, purpose, { root: c.root }));
    assert.equal(packSetting("evolve.log", c), "on", purpose);
  }
  put(c, sealRecord(rec, SEAL_PURPOSE.packSettings, { root: other.root })); // another install's key
  assert.equal(packSetting("evolve.log", c), "on");
  for (const purpose of Object.values(AGENT_SEAL_PURPOSE)) {
    put(c, sealAgent(rec, purpose, { root: c.root }));
    assert.equal(packSetting("evolve.log", c), "on", `agent ${purpose}`);
    assert.equal(packSetting("packs.enabled", c), "on");
  }
});

test("the environment can only tighten", () => {
  const c = fresh();
  const e = (extra) => ({ ...c.env, ...extra });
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
  sealed(c, { "evolve.log": "snippets", "evolve.research": "web" });
  assert.equal(packSetting("evolve.log", { env: e({ AD_EVOLVE_LOG: "snippets" }) }), "snippets");
  assert.equal(packSetting("evolve.log", { env: e({ AD_EVOLVE_LOG: "on" }) }), "on");
  assert.equal(packSetting("evolve.log", { env: e({ AD_EVOLVE_LOG: "off" }) }), "off");
  assert.equal(packSetting("evolve.research", { env: e({ AD_EVOLVE_RESEARCH: "local" }) }), "local");
  assert.equal(packSettingsView({ env: e({ AD_EVOLVE_LOG: "off" }) }).find((v) => v.key === "evolve.log").source, "env");
});

test("tightening is free and seals; the write carries no forged value into the new record", () => {
  const c = fresh();
  put(c, { "evolve.log": "snippets" }); // forged
  assert.equal(setPackSetting("handoff.draft", "off", c), "off");
  const rec = JSON.parse(fs.readFileSync(c.file, "utf8"));
  assert.equal(rec["handoff.draft"], "off");
  assert.equal("evolve.log" in rec, false, "the forged loosening was not laundered into a sealed record");
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(setPackSetting("evolve.log", "off", c), "off");
  assert.equal(packSetting("evolve.log", c), "off");
  assert.equal(packSetting("handoff.draft", c), "off", "earlier tightening is kept");
  assert.equal(setPackSetting("evolve.log", "on", c), "on", "back to the default is free");
  assert.throws(() => setPackSetting("nope", "on", c), /unknown pack setting/);
  assert.throws(() => setPackSetting("evolve.log", "banana", c), /takes off, on, snippets/);
});

test("a loosening is refused without the user's own terminal, and a refusal writes nothing", () => {
  const c = fresh();
  for (const [k, v] of Object.entries(LOOSE)) {
    assert.throws(() => setPackSetting(k, v, { ...c, interactive: false }), /user's decision/, k);
    assert.throws(() => setPackSetting(k, v, { ...c, interactive: true, proof: {} }), /user's decision/, `${k} with a proof nobody issued`);
    assert.throws(() => setPackSetting(k, v, { env: { ...c.env, AD_TOOL_SHELL: "1" }, interactive: true }), /user's decision/, `${k} from the agent's shell`);
  }
  assert.equal(fs.existsSync(c.file), false);
  assert.equal(fs.existsSync(c.epochFile), false);
  assert.equal(fs.existsSync(path.join(c.root, "memory", "wrapup.key")), false, "a refusal makes no key");
});

test("F1: the settings live in the memory/ folder, with their epoch in hooks/", () => {
  const c = fresh();
  assert.equal(packSettingsPath(c), path.join(c.root, "memory", "pack-settings.json"));
  assert.equal(setPackSetting("handoff.draft", "off", c), "off");
  assert.ok(fs.existsSync(c.file) && fs.existsSync(c.epochFile));
  assert.equal(fs.existsSync(path.join(c.root, "packs")), false, "nothing under a packs/ folder");
  if (process.platform !== "win32") for (const f of [c.file, c.epochFile]) assert.equal(fs.statSync(f).mode & 0o777, 0o600, f);
  assert.deepEqual(fs.readdirSync(path.dirname(c.file)).filter((f) => f.endsWith(".tmp")), []);
});

test("F1: a link, a hard link or an oversize file in the settings' place reads as absent (the defaults), and the note says so", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  sealed(c, { "evolve.log": "snippets" });
  assert.equal(packSetting("evolve.log", c), "snippets");
  const good = fs.readFileSync(c.file, "utf8");
  // a symlink to the (validly sealed) file elsewhere
  const elsewhere = path.join(TMP, `elsewhere-${n}.json`);
  fs.writeFileSync(elsewhere, good);
  fs.rmSync(c.file);
  fs.symlinkSync(elsewhere, c.file);
  assert.equal(packSetting("evolve.log", c), "on", "a link is never followed");
  assert.equal(readPackSettingsFile(c)["evolve.log"], undefined);
  fs.rmSync(c.file);
  // a hard link to it
  fs.linkSync(elsewhere, c.file);
  assert.equal(packSetting("evolve.log", c), "on", "a hard link is refused");
  fs.rmSync(c.file);
  // oversize: a valid-looking sealed record padded past 16 KB
  const rec = JSON.parse(good);
  fs.writeFileSync(c.file, JSON.stringify({ ...rec, pad: "x".repeat(17 * 1024) }));
  assert.equal(packSetting("evolve.log", c), "on");
  fs.writeFileSync(c.file, good);
  assert.equal(packSetting("evolve.log", c), "snippets", "the plain file counts again");
  // the epoch record as a link
  fs.rmSync(c.epochFile);
  fs.symlinkSync(path.join(TMP, "nowhere"), c.epochFile);
  assert.equal(packSetting("evolve.log", c), "on");
});

test("F1: a sealed older copy of the file fails (the epoch counter), whether the copy is of the settings, of the epoch, or of both halves taken apart", () => {
  const c = fresh();
  sealed(c, { "evolve.log": "snippets", "evolve.research": "web" }, 1);
  const old = fs.readFileSync(c.file, "utf8");
  const oldEpoch = fs.readFileSync(c.epochFile, "utf8");
  assert.equal(packSetting("evolve.log", c), "snippets");
  // the user takes the loosening back: a newer sealed file, epoch 2
  sealed(c, { "evolve.log": "off" }, 2);
  assert.equal(packSetting("evolve.log", c), "off");
  // replay the old, validly sealed file
  fs.writeFileSync(c.file, old);
  assert.equal(packSetting("evolve.log", c), "on", "old settings, current epoch: no loosening, and no stale value either");
  assert.equal(packSetting("evolve.research", c), "local");
  assert.equal(packSettingsFileNote(c), "bad-seal");
  // replay the old epoch record too (both halves of the old pair, in the two folders)
  fs.writeFileSync(c.epochFile, oldEpoch);
  assert.equal(packSetting("evolve.log", c), "snippets", "both halves put back: that is two writes into two folders");
  // the new settings with the old epoch
  sealed(c, { "evolve.log": "snippets" }, 3);
  fs.writeFileSync(c.epochFile, oldEpoch);
  assert.equal(packSetting("evolve.log", c), "on");
  // no epoch record at all: nothing loosens
  fs.rmSync(c.epochFile);
  assert.equal(packSetting("evolve.log", c), "on");
  // an epoch of another purpose, another install or a non-integer is no epoch
  for (const e of [0, -1, 1.5, "2", null]) {
    fs.writeFileSync(c.epochFile, JSON.stringify(sealRecord({ v: 1, epoch: e }, SEAL_PURPOSE.packSettingsEpoch, { root: c.root })));
    assert.equal(packSetting("evolve.log", c), "on", String(e));
  }
  fs.writeFileSync(c.epochFile, JSON.stringify(sealRecord({ v: 1, epoch: 3 }, SEAL_PURPOSE.packSettings, { root: c.root })));
  assert.equal(packSetting("evolve.log", c), "on", "the epoch is sealed under its own purpose");
});

test("F1: every write raises the epoch; the writer refuses a link in the path and leaves no temp file", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  const epochOf = () => JSON.parse(fs.readFileSync(c.epochFile, "utf8")).epoch;
  setPackSetting("handoff.draft", "off", c);
  assert.equal(epochOf(), 1);
  const first = fs.readFileSync(c.file, "utf8");
  setPackSetting("evolve.log", "off", c);
  assert.equal(epochOf(), 2);
  assert.equal(JSON.parse(fs.readFileSync(c.file, "utf8")).epoch, 2);
  assert.equal(packSetting("evolve.log", c), "off");
  fs.writeFileSync(c.file, first);
  assert.equal(packSetting("evolve.log", c), "on", "an earlier sealed write put back is not the current settings (its epoch is old)");
  assert.equal(packSetting("handoff.draft", c), "off", "what it says that is tighter than the default still counts");
  // memory/ replaced by a link: the write refuses and nothing lands outside
  const d = fresh();
  const out = path.join(TMP, `out-${n}`);
  fs.mkdirSync(out);
  fs.rmSync(path.join(d.root, "memory"), { recursive: true });
  fs.symlinkSync(out, path.join(d.root, "memory"));
  assert.throws(() => setPackSetting("handoff.draft", "off", d), /link in the path/);
  assert.deepEqual(fs.readdirSync(out), []);
  assert.equal(fs.existsSync(path.join(d.root, "hooks", "pack-settings-epoch.json")) && fs.existsSync(path.join(d.root, "memory", "pack-settings.json")), false);
  // a planted link where the settings file goes
  const e = fresh();
  fs.symlinkSync(path.join(TMP, "victim.txt"), e.file);
  fs.writeFileSync(path.join(TMP, "victim.txt"), "keep");
  assert.throws(() => setPackSetting("handoff.draft", "off", e), /not a plain file/);
  assert.equal(fs.readFileSync(path.join(TMP, "victim.txt"), "utf8"), "keep");
});

test("high-water mark: the epoch never falls back to a number an old sealed copy carries, even with the epoch record gone or rolled back", () => {
  const c = fresh();
  const epochOf = () => JSON.parse(fs.readFileSync(c.epochFile, "utf8")).epoch;
  setPackSetting("handoff.draft", "off", c); // epoch 1
  const first = fs.readFileSync(c.file, "utf8");
  const firstEpoch = fs.readFileSync(c.epochFile, "utf8");
  setPackSetting("evolve.log", "off", c); // epoch 2
  setPackSetting("map.inject", "off", c); // epoch 3
  assert.deepEqual([epochOf(), readPackHwm(c)], [3, 3]);
  assert.equal(JSON.parse(fs.readFileSync(c.file, "utf8")).hwm, 3);
  // the epoch record deleted: the next write goes to 4, not back to 1
  fs.rmSync(c.epochFile);
  setPackSetting("handoff.inject", "off", c);
  assert.equal(epochOf(), 4);
  // the epoch record rolled back to 1 (it is sealed, so it verifies): the settings carry 4, so the next write is 5
  fs.writeFileSync(c.epochFile, firstEpoch);
  assert.equal(packSetting("evolve.log", c), "off", "settings at 4 against an epoch record at 1 do not match; only values tighter than the default still count");
  setPackSetting("evolve.research", "off", c);
  assert.equal(epochOf(), 5);
  // so the very first sealed file (epoch 1) can't come back through a write path
  fs.writeFileSync(c.file, first);
  assert.equal(packSetting("handoff.draft", c), "off", "tighter values of an old file still count");
  assert.equal(readPackHwm(c), 1, "the mark comes from the sealed file that is there");
  setPackSetting("handoff.inject", "off", c);
  assert.ok(epochOf() >= 2, "from an old file the counter still moves past what that file carried");
});

test("high-water mark: a sealed record whose epoch is below its mark, or that has none, is not signed", () => {
  const c = fresh();
  putEpoch(c, 2);
  put(c, sealRecord({ "evolve.log": "snippets", epoch: 2, hwm: 5 }, SEAL_PURPOSE.packSettings, { root: c.root }));
  assert.equal(packSetting("evolve.log", c), "on", "epoch 2 below its own mark 5");
  assert.equal(packSettingsFileNote(c), "bad-seal");
  put(c, sealRecord({ "evolve.log": "snippets", epoch: 2 }, SEAL_PURPOSE.packSettings, { root: c.root }));
  assert.equal(packSetting("evolve.log", c), "on", "no mark");
  put(c, sealRecord({ "evolve.log": "snippets", epoch: 2, hwm: "2" }, SEAL_PURPOSE.packSettings, { root: c.root }));
  assert.equal(packSetting("evolve.log", c), "on", "a mark that is not an integer");
  put(c, sealRecord({ "evolve.log": "snippets", epoch: 2, hwm: 2 }, SEAL_PURPOSE.packSettings, { root: c.root }));
  assert.equal(packSetting("evolve.log", c), "snippets");
  assert.equal(readPackHwm(c), 2);
  // forged records carry no mark
  put(c, { "evolve.log": "snippets", epoch: 2, hwm: 9 });
  assert.equal(readPackHwm(c), 0);
});

test("a retired switch: a sealed file of an older version that holds plan.gate still counts, and the key itself is ignored", () => {
  const c = fresh();
  sealed(c, { "plan.gate": "off", "evolve.log": "snippets" });
  assert.equal(packSettingsFileNote(c), null);
  assert.equal(packSetting("evolve.log", c), "snippets", "the rest of the file is read as before");
  assert.equal(PACK_SETTING_KEYS.includes("plan.gate"), false);
  assert.deepEqual(readPackSettingsFile(c.env), { "evolve.log": "snippets" });
  setPackSetting("map.inject", "off", c);
  assert.equal("plan.gate" in JSON.parse(fs.readFileSync(c.file, "utf8")), false, "the next write drops it");
  put(c, { "plan.gate": "off" });
  assert.equal(packSettingsFileNote(c), null, "an unsealed one is no loosening to report");
});
