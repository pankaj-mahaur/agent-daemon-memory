// Verify settings, read on the hook path: node only (no SQLite, no git).
//   <adRoot>/verify/settings.json   {"guard": "on"|"off", "recorder": "on"|"off"}
//   <adRoot>/verify/settings.json   also {"stopcheck": "block"|"warn"|"off"}
//   env AD_VERIFY_GUARD=off|on, AD_VERIFY_RECORDER=on|off, AD_VERIFY_STOPCHECK=block|warn|off  (env wins)
// Defaults: guard on, recorder off, stopcheck block (the Stop check, src/verify/stop.mjs).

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

/** "on" or "off" for one setting: env, then the file, then the default. */
export function verifySetting(key, { env = process.env } = {}) {
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key}`);
  return onOff(env[ENV[key]]) ?? onOff(readFile(env)[key]) ?? VERIFY_SETTINGS[key];
}

const stopValue = (v) => {
  const s = String(v ?? "").trim().toLowerCase();
  return STOPCHECK_VALUES.includes(s) ? s : null;
};

/** The Stop check's mode: "block" (default), "warn" (tells the user only) or "off": env, then the file, then the default. */
export function stopcheckSetting({ env = process.env } = {}) {
  return stopValue(env[STOPCHECK_ENV]) ?? stopValue(readFile(env).stopcheck) ?? STOPCHECK_DEFAULT;
}

/**
 * Write one setting ("guard=off"). Returns the new value. Turning the guard off is the
 * user's decision: refused from an agent's shell (AD_TOOL_SHELL=1) and without a terminal
 * (interactive false). Turning it on, and the recorder, stay free.
 */
export function setVerifySetting(key, value, { env = process.env, interactive = false } = {}) {
  if (key === "stopcheck") {
    const sv = stopValue(value);
    if (!sv) throw new Error("stopcheck takes block, warn or off");
    // Loosening the Stop check (warn, off) is the user's decision, like the guard; block (the default) stays free.
    if (sv !== "block" && (env.AD_TOOL_SHELL === "1" || !interactive)) throw new Error(`Loosening the verify Stop check is the user's decision: run \`verify config stopcheck=${sv}\` in your own terminal.`);
    writePrivate(settingsPath({ env }), JSON.stringify({ ...readFile(env), stopcheck: sv }, null, 2) + "\n");
    return sv;
  }
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key} (guard, recorder, stopcheck)`);
  const v = onOff(value);
  if (!v) throw new Error(`${key} takes on or off`);
  if (key === "guard" && v === "off" && (env.AD_TOOL_SHELL === "1" || !interactive)) throw new Error("Turning the verify guard off is the user's decision: run `verify config guard=off` in your own terminal.");
  const cur = readFile(env);
  writePrivate(settingsPath({ env }), JSON.stringify({ ...cur, [key]: v }, null, 2) + "\n");
  return v;
}
