// Verify settings, read on the hook path: node only (no SQLite, no git).
//   <adRoot>/verify/settings.json   {"guard": "on"|"off", "recorder": "on"|"off"}
//   <adRoot>/verify/settings.json   also {"stopcheck": "block"|"warn"|"off"}
//   env AD_VERIFY_GUARD=on, AD_VERIFY_RECORDER=on|off, AD_VERIFY_STOPCHECK=block|warn|off
// Defaults: guard on, recorder off, stopcheck block (the Stop check, src/verify/stop.mjs).
// An environment variable can only TIGHTEN guard and stopcheck: AD_VERIFY_GUARD=on turns the
// guard on over a file that says off, AD_VERIFY_STOPCHECK never goes below the file's or the
// default's mode, and AD_VERIFY_GUARD=off is ignored. Loosening is the user's decision and
// goes through `verify config` (user-only gate + typed code, user-gate.mjs); a process that can
// set the hook's environment is not the user.
// TODO(fix/security-self-protect): the file is a user-only switch file; once the shared signing
// helper lands, an unsigned or badly signed file reads as the defaults.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { writePrivate } from "./state.mjs";

export const VERIFY_SETTINGS = Object.freeze({ guard: "on", recorder: "off" });
const ENV = { guard: "AD_VERIFY_GUARD", recorder: "AD_VERIFY_RECORDER" };
export const STOPCHECK_VALUES = Object.freeze(["block", "warn", "off"]);
export const STOPCHECK_DEFAULT = "block";
const STOPCHECK_ENV = "AD_VERIFY_STOPCHECK";

export const settingsPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "verify", "settings.json");

function readFile(env) {
  try {
    const v = JSON.parse(fs.readFileSync(settingsPath({ env }), "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

const onOff = (v) => {
  const s = String(v ?? "").trim().toLowerCase();
  return ["on", "1", "true"].includes(s) ? "on" : ["off", "0", "false"].includes(s) ? "off" : null;
};

/** "on" or "off" for one setting: the file, then the default. The environment can only tighten the guard (on) and set the recorder. */
export function verifySetting(key, { env = process.env } = {}) {
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key}`);
  const fromEnv = onOff(env[ENV[key]]);
  if (key === "guard") return fromEnv === "on" ? "on" : onOff(readFile(env).guard) ?? VERIFY_SETTINGS.guard;
  return fromEnv ?? onOff(readFile(env)[key]) ?? VERIFY_SETTINGS[key];
}

const stopValue = (v) => {
  const s = String(v ?? "").trim().toLowerCase();
  return STOPCHECK_VALUES.includes(s) ? s : null;
};
// block is the strictest.
const rank = (v) => STOPCHECK_VALUES.length - 1 - STOPCHECK_VALUES.indexOf(v);

/** The Stop check's mode: "block" (default), "warn" (tells the user only) or "off". The file or default, tightened (never loosened) by the environment. */
export function stopcheckSetting({ env = process.env } = {}) {
  const base = stopValue(readFile(env).stopcheck) ?? STOPCHECK_DEFAULT;
  const fromEnv = stopValue(env[STOPCHECK_ENV]);
  return fromEnv && rank(fromEnv) > rank(base) ? fromEnv : base;
}

/**
 * Write one setting ("guard=off"). Returns the new value. Turning the guard off, or the Stop
 * check down to warn or off, is the user's decision: it needs the user-only gate (own terminal,
 * not an agent's shell, no agent among the ancestors) and a typed confirmation code, like
 * `protect off`. Tightening (guard on, stopcheck block) and the recorder stay free.
 * Seams for tests: isTTY, ancestors, tty ({ ask }), code.
 */
export async function setVerifySetting(key, value, { env = process.env, isTTY, ancestors, tty, code } = {}) {
  const loosen = async (what, say) => {
    // Loaded only here: the hook path reads settings and never needs the gate.
    const { confirmUser } = await import("./user-gate.mjs");
    const c = await confirmUser({ what, env, isTTY, ancestors, tty, code });
    if (!c.ok) throw new Error(`Loosening the verify ${say} is the user's decision, in your own terminal with a typed code (${c.text.replace(/; nothing changed$/, "")}). Nothing changed.`);
  };
  if (key === "stopcheck") {
    const sv = stopValue(value);
    if (!sv) throw new Error("stopcheck takes block, warn or off");
    if (sv !== "block") await loosen(`Set the verify Stop check to ${sv} (a reply can then say done on unverified code)`, "Stop check");
    writePrivate(settingsPath({ env }), JSON.stringify({ ...readFile(env), stopcheck: sv }, null, 2) + "\n");
    return sv;
  }
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key} (guard, recorder, stopcheck)`);
  const v = onOff(value);
  if (!v) throw new Error(`${key} takes on or off`);
  if (key === "guard" && v === "off") await loosen("Turn the verify trust guard off (test edits are then not checked)", "guard");
  const cur = readFile(env);
  writePrivate(settingsPath({ env }), JSON.stringify({ ...cur, [key]: v }, null, 2) + "\n");
  return v;
}
