// Signing of stored proposals. A proposal file is only a record: anything that can write the
// folder could forge one. The loop keeps its files under the ad root's protected memory/ folder,
// and, as a second layer, every record carries an HMAC made with this install's own key
// (<root>/memory/wrapup.key, 0600, created once by exclusive create, never exported). Apply
// verifies it before it does anything, so a record that wasn't written by this install's submit
// or review is refused, whatever it says.
//
// The signature covers what apply acts on and what the user is shown: the content fields, the
// target, the base hash and the diff, and (version 2) the project the record belongs to, this ad root's
// own id and the record's status, so a record can't be moved to another project or install, nor a
// rejected or applied one turned back into a pending one, by anything that can only write the folder.
// A record signed before version 2 (no `sv`) verifies only under the old scheme: it is a legacy record,
// shown as pending and needing a fresh review (rereview in apply.mjs), never applied as it is.
// Signatures are lowercase hex only (an upper-case spelling decodes to the same bytes).
// Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { adRoot } from "../ad-root.mjs";
// One creator for the key and the root id, shared with security/user-seal.mjs (temp file, link, re-read: no empty file is ever read).
// This signer can MINT wrapup.key on first use (a wrap-up submit or review in a hook or MCP process the agent triggers), unlike the seals of
// the user's switches, whose writers never make a key except past the user-only gate. That is acceptable: setup (the user's own terminal) makes
// the key at install, so on an installed copy it already exists; and a seal's worth never rested on who created the key but on its not being
// readable or forgeable by what a seal guards against (the stated limit: same-user code can read it). The format is hex, as the seals read it.
import { hexOfLength, newKey, readOrCreate } from "../security/read-or-create.mjs";

/** The fields a signature covers. */
export const SIGNED = Object.freeze(["id", "kind", "title", "target", "scope", "body", "text", "type", "edits", "append", "base_sha256", "diff", "session", "created", "evidence"]);

/**
 * A pack's fields that apply acts on or the review shows (catalog-adopt: the item, and the plan the user saw).
 */
const PACK_SIGNED = ["item", "version", "as", "to_host", "plan", "writes", "about", "stops", "item_tier", "licence", "hint"];

/**
 * Fields phase 2 added (and `gate`, the trigger check's report a pack stamps into a skill change at submit, and `sources`, the web sources of a skill proposal). A record signed before them has none of them: they join the signed text only when
 * the record has them, so an earlier pending proposal still verifies.
 */
// (`gate` is a display record: apply recomputes the trigger check from the files, so a record that never had one, or one rewritten without it, only loses the line the
// review shows, never the check.)
export const SIGNED_MORE = Object.freeze(["input", "expected", "count", "note_text", "gate", "sources", ...PACK_SIGNED]);

const keyFile = () => path.join(adRoot(), "memory", "wrapup.key");

const key = () => readOrCreate(keyFile(), newKey, { valid: hexOfLength(64) });

const rootIdFile = () => path.join(adRoot(), "memory", "wrapup.rootid");

/** This ad root's own id: random, made once, kept beside the key. */
const rootId = () => readOrCreate(rootIdFile(), () => randomBytes(16).toString("hex"), { valid: hexOfLength(32) });

const HEX64 = /^[0-9a-f]{64}$/;
const sameSig = (want, got) => {
  if (typeof got !== "string" || !HEX64.test(got)) return false;
  const a = Buffer.from(want, "hex");
  const b = Buffer.from(got, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
};

const canonicalLegacy = (rec) => JSON.stringify([...SIGNED.map((k) => [k, rec[k] === undefined ? null : rec[k]]), ...SIGNED_MORE.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]])]);

// Version 2: the legacy fields plus the scheme, this root's id, the project and the status.
const canonical = (rec, project) => JSON.stringify(["wrapup-record-v2", rootId(), String(project ?? ""), rec.status ?? null, canonicalLegacy(rec)]);

/** The signature of a record's signed fields, bound to its project (version 2). The caller sets rec.sv = 2. */
export const signRecord = (rec, project) => createHmac("sha256", key()).update(canonical({ ...rec, sv: 2 }, project)).digest("hex");

/** The signature scheme from before version 2 (no project, root or status): kept to recognise old records, and for tests. */
export const signRecordLegacy = (rec) => createHmac("sha256", key()).update(canonicalLegacy(rec)).digest("hex");

/** Does this record carry a version 2 signature this install made over its current fields, project and status? */
export function verifyRecord(rec, project) {
  try {
    return rec?.sv === 2 && sameSig(signRecord(rec, project), rec.sig);
  } catch {
    return false;
  }
}

/** A record signed by this install before version 2: genuine as far as its fields go, but its status and project were never signed. */
export function isLegacyRecord(rec) {
  try {
    return rec?.sv === undefined && sameSig(signRecordLegacy(rec), rec?.sig);
  } catch {
    return false;
  }
}

/** Does a patch touch a signed field (then the record is signed again)? */
export const touchesSigned = (patch) => Object.keys(patch).some((k) => k === "status" || SIGNED.includes(k) || SIGNED_MORE.includes(k));

/** A signature over any JSON value (the undo record's operations). */
export const signJson = (value) => createHmac("sha256", key()).update(JSON.stringify(value)).digest("hex");

export function verifyJson(value, sig) {
  try {
    return sameSig(signJson(value), sig);
  } catch {
    return false;
  }
}
