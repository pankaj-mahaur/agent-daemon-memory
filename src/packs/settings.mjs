// The packs' switches, read on the hook path: node only (no SQLite, no git).
//   <adRoot>/memory/pack-settings.json   {"packs.enabled": "on", "handoff.draft": "on", ..., "epoch": 3, "mac": "<hex>"}   sealed with security/user-seal.mjs
//   <adRoot>/hooks/pack-settings-epoch.json   {"v": 1, "epoch": 3, "mac": "<hex>"}   the counter the settings must carry (an old copy fails)
// Both are read link-safe (a link, a hard link
// or a file over 16 KB reads as absent).
//   env AD_PACKS_<NAME>            may only TIGHTEN a switch (never loosen it)
// Defaults (decisions D3, D8): packs on; handoff draft and inject on; map inject on; usage log "on" (hashes, skill names and outcome codes only); research "local".
//
// Every value of a switch is ranked from tightest to loosest, and the default has a rank. A value LOOSER than the default needs the
// user: it is written only by the user-only path (settings-write.mjs), and read only from a sealed file. So a file
// that is forged, copied from another install, or unsealed can only say the default or tighter: its loosening values read as the
// default (settingsFileNote tells doctor so). The environment is the agent's own to set, so it is never a way to loosen.
//
// This module only READS (verifySealed): it never seals and never makes the key. The sealing half is settings-write.mjs, which only
// user-only commands import (a test keeps it out of the MCP server, the store and the hook steps).

import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { SEAL_PURPOSE, verifySealed } from "../security/user-seal.mjs";
import { readTextInside } from "./store.mjs";

/**
 * key → { values: tightest first, default, env, what }. "Tighter" means less reach: less data kept or shown,
 * no network. A privacy switch (handoff.draft, map.inject) is tightest when off and costs nothing to turn off.
 */
export const PACK_SETTING_DEFS = Object.freeze({
  "packs.enabled": Object.freeze({ values: Object.freeze(["on", "off"]), default: "on", env: "AD_PACKS_ENABLED", what: "the packs (plan, handoff, map, skills); off runs none of them" }),
  "handoff.draft": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_HANDOFF_DRAFT", what: "the facts-only handoff draft at the end of a session" }),
  "handoff.inject": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_HANDOFF_INJECT", what: "the one-line handoff state at session start" }),
  "map.inject": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_MAP_INJECT", what: "the one-line project map index at session start" }),
  "evolve.log": Object.freeze({ values: Object.freeze(["off", "on", "snippets"]), default: "on", env: "AD_EVOLVE_LOG", what: "the skill usage log: on keeps hashes, skill names and outcome codes; snippets also keeps prompt text" }),
  "catalog.serve": Object.freeze({ values: Object.freeze(["off", "on"]), default: "off", env: "AD_CATALOG_SERVE", what: "the catalog's search and read tools in the memory server (read at server start); the Claude Code plugin lists them until you set this to off" }),
  "guide.inject": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_GUIDE_INJECT", what: "the short guide at session start: the notes, checks and skills this project has" }),
  "guide.files": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_GUIDE_FILES", what: "the saved notes about a file, shown to Claude when it opens, changes or deletes that file (the Claude Code plugin)" }),
  "guide.moments": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_GUIDE_MOMENTS", what: "one line when a reviewed procedure of the catalog fits what you just asked for, and one naming the project's checks once code has changed in a second file" }),
  "guide.tools": Object.freeze({ values: Object.freeze(["off", "on"]), default: "on", env: "AD_GUIDE_TOOLS", what: "Claude Code loads the tools it needs most (memory_search, handoff_get, verify_plan, catalog_search, catalog_get) at the start of a session instead of on request (read at server start)" }),
  "evolve.research": Object.freeze({ values: Object.freeze(["off", "local", "web"]), default: "local", env: "AD_EVOLVE_RESEARCH", what: "research for skills: local uses repo files and results; web adds cited web research" }),
});
export const PACK_SETTING_KEYS = Object.freeze(Object.keys(PACK_SETTING_DEFS));
/** Switches an older version had: a settings file may still hold one (it is ignored) and `packs config` still takes one (it says so and changes nothing). */
export const RETIRED_SETTINGS = Object.freeze({ "plan.gate": "there is no plan gate any more, so this switch does nothing" });

const rankOf = (key, v) => PACK_SETTING_DEFS[key].values.indexOf(v);
const norm = (v) => String(v ?? "").trim().toLowerCase();
/** The value if it is one this switch takes, else null. */
export const validValue = (key, v) => (Object.hasOwn(PACK_SETTING_DEFS, key) && PACK_SETTING_DEFS[key].values.includes(norm(v)) ? norm(v) : null);

/** Is `value` looser than the switch's default (so setting it is the user's decision)? */
export const loosensPackSetting = (key, value) => {
  const v = validValue(key, value);
  return v !== null && rankOf(key, v) > rankOf(key, PACK_SETTING_DEFS[key].default);
};

export const PACK_SETTINGS_FILE = "pack-settings.json";
export const PACK_EPOCH_FILE = "pack-settings-epoch.json";
export const PACK_SETTINGS_MAX_BYTES = 16 * 1024;
export const packSettingsPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "memory", PACK_SETTINGS_FILE);
export const packEpochPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "hooks", PACK_EPOCH_FILE);

const readJson = (root, dir, name) => {
  const r = readTextInside(root, [dir], name, { maxBytes: PACK_SETTINGS_MAX_BYTES });
  if (!r.ok) return { rec: null, present: r.reason !== "absent" };
  try {
    const v = JSON.parse(r.text);
    return { rec: v && typeof v === "object" && !Array.isArray(v) ? v : null, present: true };
  } catch {
    return { rec: null, present: true };
  }
};

/** The sealed epoch (a positive integer), or 0 when there is none that verifies. */
export function readPackEpoch({ env = process.env } = {}) {
  const root = adRoot({ env });
  const { rec } = readJson(root, "hooks", PACK_EPOCH_FILE);
  return rec && Number.isSafeInteger(rec.epoch) && rec.epoch >= 1 && verifySealed(rec, SEAL_PURPOSE.packSettingsEpoch, { root }) ? rec.epoch : 0;
}

/**
 * The highest epoch any sealed settings record of this install has carried (its `hwm`, never below its own epoch), 0 when there is none.
 * Read from the sealed settings record alone, whatever the epoch record says: a writer starts from max(epoch record, this) + 1, so
 * deleting or rolling back the epoch record can never send the counter back to a number an old sealed copy already carries.
 */
export function readPackHwm({ env = process.env } = {}) {
  const root = adRoot({ env });
  const { rec } = readJson(root, "memory", PACK_SETTINGS_FILE);
  if (!rec || !verifySealed(rec, SEAL_PURPOSE.packSettings, { root })) return 0;
  const ok = (n) => (Number.isSafeInteger(n) && n >= 1 ? n : 0);
  return Math.max(ok(rec.epoch), ok(rec.hwm));
}

/**
 * The raw file: { rec, signed, present } (rec is {} when missing or unreadable). Signed means: sealed by this install for pack-settings,
 * its epoch equals the sealed epoch counter (so a sealed copy of an older file, a loosening the user has since taken back, fails), and
 * its epoch is not below the high-water mark it carries (a record that says it was once higher is refused).
 * Limit: putting back an older settings file AND an older epoch record is two writes into two folders by a process
 * (memory/ and hooks/); it is bounded by that protection, not by the seal.
 */
function readRaw(env) {
  const root = adRoot({ env });
  const { rec, present } = readJson(root, "memory", PACK_SETTINGS_FILE);
  if (!rec) return { rec: {}, signed: false, present };
  const epoch = readPackEpoch({ env });
  const signed = epoch > 0 && rec.epoch === epoch && Number.isSafeInteger(rec.hwm) && rec.epoch >= rec.hwm && verifySealed(rec, SEAL_PURPOSE.packSettings, { root });
  return { rec, signed, present: true };
}

/** The file's values that count: all valid ones when it is sealed, otherwise only the default or tighter. */
export function readPackSettingsFile(env = process.env) {
  const { rec, signed } = readRaw(env);
  const out = {};
  for (const key of PACK_SETTING_KEYS) {
    const v = validValue(key, rec[key]);
    if (v === null) continue;
    if (signed || rankOf(key, v) <= rankOf(key, PACK_SETTING_DEFS[key].default)) out[key] = v;
  }
  return out;
}

/**
 * Is there a settings file whose loosening values are being ignored? → "unsigned" | "bad-seal" | null
 * (doctor says so: the file counts as the defaults until `packs config` writes it again).
 */
export function packSettingsFileNote({ env = process.env } = {}) {
  const { rec, signed, present } = readRaw(env);
  if (!present || signed) return null;
  const loosens = PACK_SETTING_KEYS.some((k) => validValue(k, rec[k]) !== null && loosensPackSetting(k, rec[k]));
  if (!loosens) return null;
  return typeof rec.mac === "string" ? "bad-seal" : "unsigned";
}

/** One switch's value: the file (sealed, or tighter than the default), then the default; env may only tighten. */
export function packSetting(key, { env = process.env } = {}) {
  if (!Object.hasOwn(PACK_SETTING_DEFS, key)) throw new Error(`unknown pack setting ${key}`);
  const def = PACK_SETTING_DEFS[key];
  const base = readPackSettingsFile(env)[key] ?? def.default;
  const fromEnv = validValue(key, env[def.env]);
  return fromEnv !== null && rankOf(key, fromEnv) < rankOf(key, base) ? fromEnv : base;
}

/**
 * The value the user gave a switch (the file, or the environment where it tightens), or null when nobody set it. For the one place where
 * an "off" the user chose and an "off" that is only the default mean different things: the plugin's catalog tools (mcp/memory-server.mjs).
 */
export function packSettingSet(key, { env = process.env } = {}) {
  const value = packSetting(key, { env });
  return key in readPackSettingsFile(env) || validValue(key, env[PACK_SETTING_DEFS[key].env]) === value ? value : null;
}

/** Every switch as { key, value, default, source, optOut } for `packs status` and doctor. source: "default" | "settings" | "env". */
export function packSettingsView({ env = process.env } = {}) {
  const file = readPackSettingsFile(env);
  return PACK_SETTING_KEYS.map((key) => {
    const def = PACK_SETTING_DEFS[key];
    const value = packSetting(key, { env });
    const source = value === (file[key] ?? def.default) ? (key in file ? "settings" : "default") : "env";
    return { key, value, default: def.default, source, optOut: "off", what: def.what };
  });
}
