// Verification discovery (verification plan D15): one line in the session-start
// brief that names the verify-run command, shown once per project and host, then
// silent. Only for hosts that have the command (the plugin host and the launcher
// host), and only when the verify engine ships in this copy.
//
// The "shown" flag is a small JSON file under the engine's state folder,
// <adRoot>/verify/discovery.json ({ shown: { "<host>:<project key>": <ISO date> } });
// only node writes there, never the agent. Two steps so a line cut by the token
// budget or not delivered is never marked: pending() peeks, commit() marks it.
// Cheap: one read, and one locked write the first time. Fail-safe: an unreadable or
// unwritable flag file means no line (never a repeat).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adRoot } from "../ad-root.mjs";
import { writeJsonAtomic } from "../atomic-write.mjs";
import { PRODUCT } from "../product.mjs";
import { ENGINE_WIRE_HOSTS } from "./host-ids.mjs";

// command-skills.mjs's COMMAND_HOSTS, spelled out: the hook path loads no installer
// module (test/verify-discovery.test.mjs pins the two equal).
export const DISCOVERY_HOSTS = Object.freeze(["claude-code", ENGINE_WIRE_HOSTS.find((h) => h !== "ad")]);

export const discoveryFile = (root = adRoot()) => path.join(root, "verify", "discovery.json");

/** The verify engine ships in this copy (the plugin's server tree or the npm dist): src/verify next to src/memory. */
export const engineShipped = () => fs.existsSync(fileURLToPath(new URL("../verify/", import.meta.url)));

const typed = (host) => (host === DISCOVERY_HOSTS[1] ? `$${PRODUCT.package}-verify-run` : `/${PRODUCT.plugin}:verify-run`);

/** The line itself, in the form the host types its commands. */
export const discoveryLine = (host) => `Tip: \`${typed(host)}\` checks this diff (picks the right tests, runs them, reports evidence).`;

function readShown(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    return state && typeof state === "object" && state.shown && typeof state.shown === "object" ? state.shown : null;
  } catch (e) {
    return e?.code === "ENOENT" ? {} : null;
  }
}

/**
 * The pending discovery line for this project and host, or null (shown before, not a
 * command host, no engine, unreadable flag). → { line, commit(): Promise<boolean> }
 * @param {{ key: string|null, host?: string|null, root?: string, now?: number, engine?: boolean }} o
 */
export function pendingDiscovery({ key, host = null, root, now = Date.now(), engine } = {}) {
  if (!key || !DISCOVERY_HOSTS.includes(host)) return null;
  if (!(engine ?? engineShipped())) return null;
  const file = discoveryFile(root);
  const id = `${host}:${key}`;
  const shown = readShown(file);
  if (!shown || Object.hasOwn(shown, id)) return null;
  return {
    line: discoveryLine(host),
    async commit() {
      const lock = `${file}.lock`;
      let fd = null;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        try {
          if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { force: true }); // left by a crashed start
        } catch { /* no lock */ }
        fd = fs.openSync(lock, "wx"); // another start holds it: skip, it marks the same thing
        const latest = readShown(file);
        if (!latest) return false;
        if (!Object.hasOwn(latest, id)) await writeJsonAtomic(file, { shown: { ...latest, [id]: new Date(now).toISOString() } });
        return true;
      } catch {
        return false;
      } finally {
        if (fd !== null) {
          fs.closeSync(fd);
          fs.rmSync(lock, { force: true });
        }
      }
    },
  };
}
