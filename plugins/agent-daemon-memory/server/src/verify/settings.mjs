// Verify settings, read on the hook path: node only (no SQLite, no git).
//   <adRoot>/verify/settings.json   {"guard": "on"|"off", "recorder": "on"|"off", "stopcheck": "block"|"warn"|"off", "mac": "<hex>"}
//   env AD_VERIFY_GUARD=on, AD_VERIFY_RECORDER=on|off, AD_VERIFY_STOPCHECK=block|warn  (env may only TIGHTEN)
// Defaults: guard on, recorder off, stopcheck block (the Stop check, src/verify/stop.mjs).
//
// The file is the user's switch, so it is tamper-evident: `verify config` (the user-only path) writes it sealed
// with the install's own secret (security/user-seal.mjs), and a file that isn't sealed that way (forged, copied
// from another install, written before the seal) can only say what is the default or tighter: its `guard=off`
// and `stopcheck=warn|off` read as on and block. The environment can't loosen either: an agent's own shell
// sets env for the commands it runs, and a loosening env var would be a switch it holds. (Tests that need
// one arm the test seams: memory/gate-env.mjs; the published package has none.)

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { writePrivate } from "./state.mjs";
import { SEAL_PURPOSE, ensureSealKey, readSealKey, sealRecord, verifySealed } from "../security/user-seal.mjs";
import { seamsOn } from "../memory/gate-env.mjs";
import { isUserOnlyProof } from "../security/user-proof.mjs";

export const VERIFY_SETTINGS = Object.freeze({ guard: "on", recorder: "off" });
const ENV = { guard: "AD_VERIFY_GUARD", recorder: "AD_VERIFY_RECORDER" };
export const STOPCHECK_VALUES = Object.freeze(["block", "warn", "off"]);
export const STOPCHECK_DEFAULT = "block";
const STOPCHECK_ENV = "AD_VERIFY_STOPCHECK";

export const settingsPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "verify", "settings.json");

/** May an environment variable loosen a verify setting? Only a test that armed the seams (never the published package). */
export const envMayLoosen = () => seamsOn();

/** The raw file: { rec, signed } (rec is {} when missing or unreadable). */
function readRaw(env) {
  try {
    const v = JSON.parse(fs.readFileSync(settingsPath({ env }), "utf8"));
    if (!v || typeof v !== "object" || Array.isArray(v)) return { rec: {}, signed: false, present: true };
    return { rec: v, signed: verifySealed(v, SEAL_PURPOSE.verifySettings, { root: adRoot({ env }) }), present: true };
  } catch (e) {
    return { rec: {}, signed: false, present: e?.code !== "ENOENT" };
  }
}

const onOff = (v) => {
  const s = String(v ?? "").trim().toLowerCase();
  return ["on", "1", "true"].includes(s) ? "on" : ["off", "0", "false"].includes(s) ? "off" : null;
};
const stopValue = (v) => {
  const s = String(v ?? "").trim().toLowerCase();
  return STOPCHECK_VALUES.includes(s) ? s : null;
};
// block is the tightest, off the loosest.
const TIGHT = { block: 0, warn: 1, off: 2 };

/**
 * The file's values that count: all of them when it is sealed, otherwise only what is the default or tighter.
 * (An unsigned `recorder` is kept: the recorder only records, it grants nothing.)
 */
function readFile(env) {
  const { rec, signed } = readRaw(env);
  if (signed) return rec;
  const out = {};
  if (onOff(rec.guard) === "on") out.guard = "on";
  if (onOff(rec.recorder)) out.recorder = rec.recorder;
  if (stopValue(rec.stopcheck) === "block") out.stopcheck = "block";
  return out;
}

/**
 * Is there a settings file whose loosening values are being ignored? → "unsigned" | "bad-seal" | null
 * (doctor says so: the file counts as the defaults until `verify config` writes it again).
 */
export function settingsFileNote({ env = process.env } = {}) {
  const { rec, signed, present } = readRaw(env);
  if (!present || signed) return null;
  const loosens = onOff(rec.guard) === "off" || (stopValue(rec.stopcheck) && stopValue(rec.stopcheck) !== "block");
  if (!loosens) return null;
  return typeof rec.mac === "string" ? "bad-seal" : "unsigned";
}

/** "on" or "off" for one setting: the file (sealed), then the default; env may only tighten (guard on) or set the recorder. */
export function verifySetting(key, { env = process.env } = {}) {
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key}`);
  const fromEnv = onOff(env[ENV[key]]);
  const base = onOff(readFile(env)[key]) ?? VERIFY_SETTINGS[key];
  // Tightening: the guard on. The recorder isn't a protection: either value from env counts, as before.
  if (key === "guard") return fromEnv === "on" || (fromEnv === "off" && envMayLoosen()) ? fromEnv : base;
  return fromEnv ?? base;
}

/** Does setting `key` to `value` loosen it (the guard off, the Stop check warn or off)? The CLI asks for the dialog code first. */
export const loosensSetting = (key, value) => (key === "guard" && onOff(value) === "off") || (key === "stopcheck" && ["warn", "off"].includes(stopValue(value)));

/** The Stop check's mode: "block" (default), "warn" (tells the user only) or "off": the file (sealed), then the default; env may only tighten. */
export function stopcheckSetting({ env = process.env } = {}) {
  const base = stopValue(readFile(env).stopcheck) ?? STOPCHECK_DEFAULT;
  const fromEnv = stopValue(env[STOPCHECK_ENV]);
  if (!fromEnv) return base;
  return TIGHT[fromEnv] < TIGHT[base] || envMayLoosen() ? fromEnv : base;
}

/**
 * Write one setting ("guard=off"). Returns the new value. Loosening the guard or the Stop check is the
 * user's decision: refused from an agent's shell (the shared user-only gate: security/user-only.mjs, which also
 * looks for an agent process above this one) and without a terminal (interactive false). Tightening and the
 * recorder stay free. The record is written sealed (security/user-seal.mjs); only values that already count
 * (sealed ones, or the default and tighter) are carried into it, so a write never launders a forged value.
 * `proof`: what userOnlyConfirm (security/user-only.mjs) issued after the dialog code; a loosening takes one.
 */
export function setVerifySetting(key, value, { env = process.env, interactive = false, proof } = {}) {
  const gate = (what, why) => {
    // A loosening takes the proof userOnlyConfirm issues once every refusal (agent shell, no terminal, an agent above) is past and the dialog
    // code is typed: this hook-path module checks the proof and the cheap signs only; the parent-chain probe stays in security/user-only.mjs.
    const text = !interactive ? "this needs an interactive terminal (your own, not a script or a pipe)." : env.AD_TOOL_SHELL === "1" ? "it can't run from the agent's own shell." : isUserOnlyProof(proof) ? null : "it needs the code from the dialog (run `verify config` in your own terminal)";
    if (text) throw new Error(`${what} is the user's decision: run \`verify config ${why}\` in your own terminal. (${text})`);
  };
  const root = adRoot({ env });
  // A loosening has passed the user-only gate (and may make the key); anything else only seals when a key is already there, and
  // without one is written unsealed (an unsealed file can say the defaults or tighter, which is all that kind of write is).
  const write = (patch, loosening) => {
    if (loosening) ensureSealKey(root);
    const rec = { ...readFile(env), ...patch };
    const next = readSealKey(root) ? sealRecord(rec, SEAL_PURPOSE.verifySettings, { root }) : rec;
    writePrivate(settingsPath({ env }), JSON.stringify(next, null, 2) + "\n");
  };
  if (key === "stopcheck") {
    const sv = stopValue(value);
    if (!sv) throw new Error("stopcheck takes block, warn or off");
    // Loosening the Stop check (warn, off) is the user's decision, like the guard; block (the default) stays free.
    if (sv !== "block") gate("Loosening the verify Stop check", `stopcheck=${sv}`);
    write({ stopcheck: sv }, sv !== "block");
    return sv;
  }
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key} (guard, recorder, stopcheck)`);
  const v = onOff(value);
  if (!v) throw new Error(`${key} takes on or off`);
  if (key === "guard" && v === "off") gate("Turning the verify guard off", "guard=off");
  write({ [key]: v }, key === "guard" && v === "off");
  return v;
}
