// Verify settings, read on the hook path: node only (no SQLite, no git).
//   <adRoot>/verify/settings.json   {"guard": "on"|"off", "recorder": "on"|"off"}
//   env AD_VERIFY_GUARD=off|on, AD_VERIFY_RECORDER=on|off  (env wins)
// Defaults: guard on, recorder off.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { writePrivate } from "./state.mjs";

export const VERIFY_SETTINGS = Object.freeze({ guard: "on", recorder: "off" });
const ENV = { guard: "AD_VERIFY_GUARD", recorder: "AD_VERIFY_RECORDER" };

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

/**
 * Write one setting ("guard=off"). Returns the new value. Turning the guard off is the
 * user's decision: refused from an agent's shell (AD_TOOL_SHELL=1) and without a terminal
 * (interactive false). Turning it on, and the recorder, stay free.
 */
export function setVerifySetting(key, value, { env = process.env, interactive = false } = {}) {
  if (!(key in VERIFY_SETTINGS)) throw new Error(`unknown verify setting ${key} (guard, recorder)`);
  const v = onOff(value);
  if (!v) throw new Error(`${key} takes on or off`);
  if (key === "guard" && v === "off" && (env.AD_TOOL_SHELL === "1" || !interactive)) throw new Error("Turning the verify guard off is the user's decision: run `verify config guard=off` in your own terminal.");
  const cur = readFile(env);
  writePrivate(settingsPath({ env }), JSON.stringify({ ...cur, [key]: v }, null, 2) + "\n");
  return v;
}
