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

/** The fields a signature covers. */
export const SIGNED = Object.freeze(["id", "kind", "title", "target", "scope", "body", "text", "type", "edits", "append", "base_sha256", "diff", "session", "created", "evidence"]);

/**
 * Fields phase 2 added. A record signed before them has none of them: they join the signed text only when
 * the record has them, so an earlier pending proposal still verifies.
 */
export const SIGNED_MORE = Object.freeze(["input", "expected", "count", "note_text"]);

const keyFile = () => path.join(adRoot(), "memory", "wrapup.key");

/**
 * The file's text, made once when it is missing. The file appears whole or not at all: the value is written to a temp file and
 * linked into place (a link fails if the file exists, so two processes agree on one winner), and a reader that meets an empty
 * file (another process's older, non-atomic create) reads again until it isn't.
 */
function readOrCreate(file, make) {
  const read = () => {
    for (let i = 0; i < 50; i++) {
      try {
        const v = fs.readFileSync(file, "utf8").trim();
        if (v) return v;
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); // 10 ms
    }
    return null;
  };
  const have = read();
  if (have) return have;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, make(), { flag: "wx", mode: 0o600 });
  try {
    fs.linkSync(tmp, file);
  } catch (e) {
    if (e.code !== "EEXIST") {
      // no hard links here (some file systems): rename, which can't leave a half-written file either
      if (!fs.existsSync(file)) fs.renameSync(tmp, file);
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const v = read();
  if (!v) throw new Error(`${file} could not be created`);
  return v;
}

const key = () => readOrCreate(keyFile(), () => randomBytes(32).toString("hex"));

const rootIdFile = () => path.join(adRoot(), "memory", "wrapup.rootid");

/** This ad root's own id: random, made once, kept beside the key. */
const rootId = () => readOrCreate(rootIdFile(), () => randomBytes(16).toString("hex"));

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
