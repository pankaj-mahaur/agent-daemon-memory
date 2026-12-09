// The user's switch for self-protection (owner request, 9 Dec 2026). While it is off, the
// self-protection check (self-protect.mjs) makes no decision; the rules and the starter safety
// policy are not touched. The file lives in ad's own protected state (<root>/memory/), so the
// check itself denies a write to it from the agent's shell while self-protection is on, and
// only `protect off` (protect-cli.mjs: the review token and the typed code, in the user's own
// terminal) writes it. The record is sealed with an HMAC made with the install's own secret
// (security/user-seal.mjs), so a file written any other way (forged, copied from another
// install, an older unsigned one) is no switch. Reading is fail-safe: a missing, unreadable,
// malformed, oversized, linked, unsigned, badly signed or expired file means ON. Loaded on the
// tool-call path: node built-ins only.
//
//   readSwitch({ root, now })  → { off: false, why } | { off: true, since, until }   (until: null = until `protect on`)
//   why: missing | unreadable | malformed | unsigned | bad-seal | stale | expired | too large | not a regular file
//
// Read-only on purpose: hooks load this file. The writers (off, on) are in memory/protect-cli.mjs,
// which no hook or MCP server reaches.

import fs from "node:fs";
import path from "node:path";
import { SEAL_PURPOSE, verifySealed } from "../security/user-seal.mjs";

export const SWITCH_FILE = "self-protect-off.json";
export const EPOCH_FILE = "self-protect-epoch.json";
const MAX_BYTES = 1024;

/** Where the switch file is kept: inside ad's protected `memory/` folder. */
export const switchPath = (root) => path.join(root, "memory", SWITCH_FILE);
/** The two places the epoch is kept: memory/ and hooks/ (both ad-guarded folders). They must agree. */
export const epochPaths = (root) => [path.join(root, "memory", EPOCH_FILE), path.join(root, "hooks", EPOCH_FILE)];
export const epochPath = (root) => epochPaths(root)[0];

function readEpochFile(file, root, fsx) {
  try {
    const st = fsx.lstatSync(file);
    if (!st.isFile() || st.size > MAX_BYTES) return null;
    const rec = JSON.parse(fsx.readFileSync(file, "utf8"));
    if (!rec || typeof rec !== "object" || rec.v !== 1 || !Number.isSafeInteger(rec.epoch) || rec.epoch < 0) return null;
    return verifySealed(rec, SEAL_PURPOSE.protectEpoch, { root }) ? rec.epoch : null;
  } catch {
    return null;
  }
}

/**
 * The switch's epoch: a counter that `protect on` raises and every `protect off` seal carries, so an old sealed "off" record can't be put
 * back after the user turned protection on. It is kept as two records sealed with the install's key, one in memory/ and one in hooks/, that
 * must agree: a missing file, an older copy put back in one place, a record from another install or an unsealed one all read as null, and the
 * switch then reads as on (`protect off` writes both anew). → the epoch, or null
 */
export function readEpoch(root, { fsx = fs } = {}) {
  const [a, b] = epochPaths(root).map((f) => readEpochFile(f, root, fsx));
  return a !== null && a === b ? a : null;
}

const isoMs = (s) => (typeof s === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s) ? Date.parse(s) : NaN);

/**
 * Is self-protection switched off right now? Anything but a well-formed, unexpired record
 * of the off state reads as on.
 * @param {{root: string, now?: number, fsx?: typeof fs}} o
 */
export function readSwitch({ root, now = Date.now(), fsx = fs } = {}) {
  let rec;
  try {
    const file = switchPath(root);
    const st = fsx.lstatSync(file);
    if (!st.isFile()) return { off: false, why: "not a regular file" };
    if (st.size > MAX_BYTES) return { off: false, why: "too large" };
    rec = JSON.parse(fsx.readFileSync(file, "utf8"));
  } catch (e) {
    return { off: false, why: e?.code === "ENOENT" ? "missing" : "unreadable" };
  }
  if (!rec || typeof rec !== "object" || Array.isArray(rec) || rec.v !== 1 || rec.off !== true) return { off: false, why: "malformed" };
  // Only the user-only `protect off` seals a record: an unsigned file (forged, or from before the seal) is on.
  if (typeof rec.mac !== "string") return { off: false, why: "unsigned" };
  if (!verifySealed(rec, SEAL_PURPOSE.protectOff, { root })) return { off: false, why: "bad-seal" };
  // A record from before the last `protect on` (an older epoch) is no longer the user's word.
  const epoch = readEpoch(root, { fsx });
  if (epoch === null || rec.epoch !== epoch) return { off: false, why: "stale" };
  const since = isoMs(rec.since);
  if (!Number.isFinite(since)) return { off: false, why: "malformed" };
  if (rec.until === null) return { off: true, since: rec.since, until: null };
  const until = isoMs(rec.until);
  if (!Number.isFinite(until)) return { off: false, why: "malformed" };
  if (until <= now) return { off: false, why: "expired" };
  return { off: true, since: rec.since, until: rec.until };
}

/** "2026-12-09 14:30 UTC" */
export const atText = (iso) => `${String(iso).slice(0, 16).replace("T", " ")} UTC`;

/** "since 2026-12-09 14:30 UTC (until 2026-12-09 15:30 UTC)" / "(until you turn it on)" */
export const spanText = (s) => `since ${atText(s.since)} (${s.until ? `until ${atText(s.until)}` : "until you turn it on"})`;

/**
 * The one-line notice for a session start while self-protection is off, or null. No command:
 * the notice may reach the model, and turning it back on is the user's to do.
 */
export function offNotice({ root, now = Date.now(), product = "" } = {}) {
  const s = readSwitch({ root, now });
  return s.off ? `${product ? `${product}: ` : ""}self-protection is off ${spanText(s)}, as you set it` : null;
}
