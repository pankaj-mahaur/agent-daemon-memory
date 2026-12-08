// Verification discovery (verification plan D15): one line in the session-start
// brief that names the verify-run command, shown once per project, then silent.
// The "shown" flag is a small JSON file under the engine's state folder,
// <adRoot>/verify/discovery.json ({ shown: { <project key>: <ISO date> } }); only node
// writes there, never the agent. Cheap: one read and, the first time, one write.
// Fail-safe: an unreadable or unwritable flag file means no line (never a repeat).

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { writeJsonAtomic } from "../atomic-write.mjs";
import { PRODUCT } from "../product.mjs";
import { ENGINE_WIRE_HOSTS } from "./host-ids.mjs";

export const discoveryFile = (root = adRoot()) => path.join(root, "verify", "discovery.json");

// The hook path loads no installer module, so this spells out command-skills.mjs's
// invocation() for verify-run (test/verify-discovery.test.mjs pins the two equal):
// hosts on the engine's wire type `$<package>-verify-run`, the rest the plugin's form.
const typed = (host) => (ENGINE_WIRE_HOSTS.includes(host) && host !== "ad" ? `$${PRODUCT.package}-verify-run` : `/${PRODUCT.plugin}:verify-run`);

/** The line itself, in the form the host types its commands. */
export const discoveryLine = (host) => `Tip: \`${typed(host)}\` checks this diff (picks the right tests, runs them, reports evidence).`;

/**
 * The discovery line for this project, or null when it was shown before. Marks it shown.
 * @param {{ key: string|null, host?: string|null, root?: string, now?: number }} o
 */
export async function verifyDiscovery({ key, host = null, root, now = Date.now() } = {}) {
  if (!key) return null;
  const file = discoveryFile(root);
  let state = { shown: {} };
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!state || typeof state !== "object" || typeof state.shown !== "object" || !state.shown) return null;
  } catch (e) {
    if (e?.code !== "ENOENT") return null;
  }
  if (Object.hasOwn(state.shown, key)) return null;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await writeJsonAtomic(file, { shown: { ...state.shown, [key]: new Date(now).toISOString() } });
  } catch {
    return null;
  }
  return discoveryLine(host);
}
