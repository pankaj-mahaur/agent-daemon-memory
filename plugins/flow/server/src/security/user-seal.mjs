// Tamper-evident records for the user's own switches (self-protection's off switch, the
// verify guard and Stop-check settings). A plain JSON file in ad's folder can be forged by
// anything that gets a write through, so each of these records carries an HMAC made with the
// install's own secret, the key the wrap-up proposals are already signed with
// (<root>/memory/wrapup.key, 0600, created once by exclusive create, never exported):
//
//   ensureSealKey(root)                     → the key, made once; only setup and the user-only paths call it
//   sealRecord(rec, purpose, { root })      → rec with a `mac`; reads the key, throws when there is none
//   verifySealed(rec, purpose, { root })    → true only for a record this install's key sealed for that purpose
//
// The purpose is part of what is signed, so a wrap-up signature, or the seal of one switch,
// is no seal for another. A reader never creates the key: a missing, unreadable or malformed
// key verifies nothing, so every sealed switch then reads as "not set" (on, the safe side).
// Node built-ins only: hooks load this.
//
// What this is not: a boundary against code that runs as the user and can read the key file.
// self-protect denies an agent shell reading it (hooks/self-protect-state.mjs), but the Read
// tool and a host that doesn't route a call to the hook can still see it. The seal stops a
// forged or copied file, not a process that already has the user's file permissions.

import fs from "node:fs";
import path from "node:path";
import { hexOfLength, hexPartialOf, newKey, readOrCreate } from "./read-or-create.mjs";

// node:crypto is loaded on first use: the hook path imports this module on every tool call and only some calls verify a seal.
const crypto = () => process.getBuiltinModule("node:crypto");

export const KEY_FILE = "wrapup.key";
const KEY_RE = /^[0-9a-f]{64}$/;

/** The purposes a seal is made for. */
export const SEAL_PURPOSE = Object.freeze({
  protectOff: "self-protect-off",
  protectEpoch: "self-protect-epoch",
  verifySettings: "verify-settings",
  adRoots: "ad-roots",
  repoTrust: "verify-repo-trust",
  // The packs' user-only records (packs/settings*.mjs and the user-only commands). The agent side has its own signer, security/agent-seal.mjs.
  packSettings: "pack-settings",
  packSettingsEpoch: "pack-settings-epoch",
  planApprove: "plan-approve",
  mapAccepted: "map-accepted",
  handoffReviewed: "handoff-reviewed",
});

/** Where the install's secret is kept: inside ad's protected `memory/` folder. */
export const keyPath = (root) => path.join(root, "memory", KEY_FILE);

/** The key, or null when there is none (or it isn't a regular file of the right shape). Never creates it. */
export function readSealKey(root, { fsx = fs } = {}) {
  try {
    const file = keyPath(root);
    const st = fsx.lstatSync(file);
    if (!st.isFile() || st.size > 256) return null;
    const k = fsx.readFileSync(file, "utf8").trim();
    return KEY_RE.test(k) ? k : null;
  } catch {
    return null;
  }
}

/** The key, made once when there is none (by the creator wrapup/sign.mjs shares: temp file, link, re-read). Only setup and the user-only paths call this. */
export function ensureSealKey(root, { fsx = fs } = {}) {
  const have = readSealKey(root, { fsx });
  if (have) return have;
  // (A file that is there but isn't a key is left alone: readOrCreate returns it, and the check below refuses it.)
  // (heal: a zero-byte key file, which can only be a dead writer's, is replaced: this is a user-only path.)
  const k = readOrCreate(keyPath(root), newKey, { heal: true, fsx, valid: hexOfLength(64), partial: hexPartialOf(64) });
  if (!KEY_RE.test(k)) throw new Error("the signing key in ad's folder isn't readable");
  return k;
}

// Key order never changes a signature: the fields are signed sorted by name.
const canonical = (rec) => JSON.stringify(Object.keys(rec).filter((k) => k !== "mac").sort().map((k) => [k, rec[k]]));
const macOf = (rec, purpose, key) => crypto().createHmac("sha256", key).update(`ad-seal-v1\0${purpose}\0${canonical(rec)}`).digest("hex");

/**
 * The record with its `mac`. Reads the key and never makes one: it throws when there is none. Only setup and the user-only paths
 * (`protect off`, `verify config` loosening, registering a root) call ensureSealKey, so code that merely seals can't mint a key.
 */
export function sealRecord(rec, purpose, { root } = {}) {
  const key = readSealKey(root);
  if (!key) throw new Error("no signing key in ad's folder: setup (or the user's own command) makes it");
  const body = { ...rec };
  delete body.mac;
  return { ...body, mac: macOf(body, purpose, key) };
}

/** Was this record sealed by this install's key for this purpose, and not changed since? */
export function verifySealed(rec, purpose, { root } = {}) {
  try {
    if (!rec || typeof rec !== "object" || Array.isArray(rec) || typeof rec.mac !== "string" || !/^[0-9a-f]{64}$/.test(rec.mac)) return false;
    const key = readSealKey(root);
    if (!key) return false;
    const want = Buffer.from(macOf(rec, purpose, key), "hex");
    const got = Buffer.from(rec.mac, "hex");
    return want.length === got.length && crypto().timingSafeEqual(want, got);
  } catch {
    return false;
  }
}
