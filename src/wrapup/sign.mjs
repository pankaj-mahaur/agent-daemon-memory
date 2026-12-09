// Signing of stored proposals. A proposal file is only a record: anything that can write the
// folder could forge one. The loop keeps its files under the ad root's protected memory/ folder,
// and, as a second layer, every record carries an HMAC made with this install's own key
// (<root>/memory/wrapup.key, 0600, created once by exclusive create, never exported). Apply
// verifies it before it does anything, so a record that wasn't written by this install's submit
// or review is refused, whatever it says.
//
// The signature covers what apply acts on and what the user is shown: the content fields, the
// target, the base hash and the diff. Status changes (applied, rejected, expired) don't resign.
// Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { adRoot } from "../ad-root.mjs";

/** The fields a signature covers. */
export const SIGNED = Object.freeze(["id", "kind", "title", "target", "scope", "body", "text", "type", "edits", "append", "base_sha256", "diff", "session", "created", "evidence"]);

/**
 * Fields phase 2 added. A record signed before them has none of them: they join the signed text only when
 * the record has them, so an earlier pending proposal still verifies.
 */
export const SIGNED_MORE = Object.freeze(["input", "expected", "count", "note_text"]);

const keyFile = () => path.join(adRoot(), "memory", "wrapup.key");

function key() {
  const file = keyFile();
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  return fs.readFileSync(file, "utf8").trim();
}

const canonical = (rec) => JSON.stringify([...SIGNED.map((k) => [k, rec[k] === undefined ? null : rec[k]]), ...SIGNED_MORE.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]])]);

/** The signature of a record's signed fields. */
export const signRecord = (rec) => createHmac("sha256", key()).update(canonical(rec)).digest("hex");

/** Does this record carry a signature this install made over its current fields? */
export function verifyRecord(rec) {
  try {
    if (!rec || typeof rec.sig !== "string" || rec.sig.length !== 64) return false;
    const want = Buffer.from(signRecord(rec), "hex");
    const got = Buffer.from(rec.sig, "hex");
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

/** Does a patch touch a signed field (then the record is signed again)? */
export const touchesSigned = (patch) => Object.keys(patch).some((k) => SIGNED.includes(k) || SIGNED_MORE.includes(k));

/** A signature over any JSON value (the undo record's operations). */
export const signJson = (value) => createHmac("sha256", key()).update(JSON.stringify(value)).digest("hex");

export function verifyJson(value, sig) {
  try {
    if (typeof sig !== "string" || sig.length !== 64) return false;
    const want = Buffer.from(signJson(value), "hex");
    const got = Buffer.from(sig, "hex");
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}
