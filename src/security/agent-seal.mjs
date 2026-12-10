// The signer for what the agent's own processes write (the packs: handoff, plan, project map, skill evals). The MCP server,
// the hook steps and the engine can all reach this module, so it is NOT the user's signer and it holds no user authority:
//
//   sealAgent(rec, purpose, { root, bind })    → rec with a `mac`; creates the key on first use
//   verifyAgent(rec, purpose, { root, bind })  → true only for a record this install's agent key sealed for that purpose (and place)
//
// What its MAC means: "this install's engine wrote this record". Integrity, nothing more: not review, not approval, not quality.
// Docs and UI say "recorded". A typed approval or an accepted map is a user-seal record (security/user-seal.mjs), never this one.
//
// Kept apart from security/user-seal.mjs on purpose:
//   - its own key file <root>/memory/pack-agent.key (0600, made once by security/read-or-create.mjs, never exported)
//   - its own MAC domain tag "ad-agent-seal-v1" (user-seal's is "ad-seal-v1")
//   - its own purposes: a frozen enum below. A name outside it throws, and none of its values is a user-seal purpose, so a MAC made
//     here never verifies as a user seal and a user seal never verifies here (a different key and a different domain, twice).
// It imports nothing from user-seal and names no user-seal purpose (a test reads this file's text to keep it so).
// Same honest limit as user-seal: a process with the user's file permissions is out of scope. self-protect denies an agent shell
// the key file and this module's name (hooks/self-protect-state.mjs); the Read tool is not in the hook matcher (docs/security.md).
// Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readOrCreate, newKey, hexOfLength, sweepTemps } from "./read-or-create.mjs";

export const AGENT_KEY_FILE = "pack-agent.key";
const KEY_RE = /^[0-9a-f]{64}$/;
const DOMAIN = "ad-agent-seal-v1";

/** The purposes an agent-side seal is made for. Frozen: a new pack record kind is added here, in review. */
export const AGENT_SEAL_PURPOSE = Object.freeze({
  handoffRecord: "handoff-record",
  planRecord: "plan-record",
  planRound: "plan-round",
  mapIndex: "map-index",
  skillEvals: "skill-evals",
  // The place a handoff proposal was made (branch and repository hashes): set by the plugin's handoff_propose, so a model-written proposal cannot claim one.
  handoffBound: "handoff-bound",
});
const PURPOSES = new Set(Object.values(AGENT_SEAL_PURPOSE));

const need = (purpose) => {
  if (!PURPOSES.has(purpose)) throw new Error(`agent-seal: ${JSON.stringify(String(purpose)).slice(0, 40)} is not an agent seal purpose`);
};

/** Where the agent key is kept: ad's protected `memory/` folder, beside (and apart from) the user's key. */
export const agentKeyPath = (root) => path.join(root, "memory", AGENT_KEY_FILE);

/** The key, or null when there is none (or it isn't a regular file of the right shape). Never creates it. */
export function readAgentKey(root, { fsx = fs } = {}) {
  try {
    const file = agentKeyPath(root);
    const st = fsx.lstatSync(file);
    if (!st.isFile() || st.nlink !== 1 || st.size > 256) return null; // (a second name for the key file is no key)
    const k = fsx.readFileSync(file, "utf8").trim();
    return KEY_RE.test(k) ? k : null;
  } catch {
    return null;
  }
}

/** The key, made once when there is none. Refuses a link or anything that isn't a well-formed key file (never trusts one). */
export function ensureAgentKey(root, { fsx = fs } = {}) {
  const file = agentKeyPath(root);
  // The key goes into <root>/memory: that folder must be a real folder, never a link that would take the key somewhere else.
  try {
    const mem = fsx.lstatSync(path.dirname(file));
    if (mem.isSymbolicLink() || !mem.isDirectory()) throw new Error("memory/ in ad's folder isn't a plain folder; the agent key is not made there");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  let st = null;
  try {
    st = fsx.lstatSync(file);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (st && (!st.isFile() || st.size > 256)) throw new Error("the agent key in ad's folder isn't a plain file");
  // Temp names a crash or a locked removal left: swept when the key is not there yet (its creation, rare) or already has a second name; every
  // other call (each pack-store write) skips the folder listing, which costs ~19 ms at 22k entries. A read that fails sweeps below.
  if (!st || st.nlink > 1) sweepTemps(file, { fsx });
  const k = readOrCreate(file, newKey, { fsx, valid: hexOfLength(64) });
  // Read back through the checking reader: a file that appeared as a link or with a bad shape is refused, not used.
  // (A winner that has just linked its temp file into place still has two names for a moment: wait that out, it is not a bad key.)
  let back = readAgentKey(root, { fsx });
  for (let i = 0; i < 100 && !back; i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    // Still two names after a moment: the winner's temp name is stuck (its removal was locked, or it died): clear it, the key itself stays.
    if (i === 20) sweepTemps(file, { fsx });
    back = readAgentKey(root, { fsx });
  }
  if (!back || back !== k) throw new Error("the agent key in ad's folder isn't readable");
  return back;
}

// Key order never changes a signature: the fields are signed sorted by name. `bind` ties the record to where it lives
// (store, project and name), so a valid record copied to another place or another project does not verify there.
const canonical = (rec) => JSON.stringify(Object.keys(rec).filter((k) => k !== "mac").sort().map((k) => [k, rec[k]]));
const macOf = (rec, purpose, bind, key) => createHmac("sha256", key).update(`${DOMAIN}\0${purpose}\0${String(bind ?? "")}\0${canonical(rec)}`).digest("hex");

/**
 * The record exactly as JSON will keep it: a field that is undefined is dropped before it is signed (it would otherwise be signed as null
 * and read back missing), and a value JSON would change (NaN, Infinity: null) or cannot hold (BigInt) throws.
 */
export function normaliseRecord(rec) {
  return JSON.parse(
    JSON.stringify(rec, (_k, v) => {
      if (typeof v === "bigint") throw new TypeError("a BigInt can't be sealed");
      if (typeof v === "number" && !Number.isFinite(v)) throw new TypeError("a number that is not finite can't be sealed");
      return v;
    })
  );
}

/** The record with its `mac`. Creates the key on first use. */
export function sealAgent(rec, purpose, { root, bind = "" } = {}) {
  need(purpose);
  const body = normaliseRecord(rec);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TypeError("agent-seal: a record is an object");
  const key = ensureAgentKey(root);
  delete body.mac;
  return { ...body, mac: macOf(body, purpose, bind, key) };
}

/** Was this record sealed by this install's agent key for this purpose and place, and not changed since? Never creates the key. */
export function verifyAgent(rec, purpose, { root, bind = "" } = {}) {
  try {
    need(purpose);
    if (!rec || typeof rec !== "object" || Array.isArray(rec) || typeof rec.mac !== "string" || !/^[0-9a-f]{64}$/.test(rec.mac)) return false;
    const key = readAgentKey(root);
    if (!key) return false;
    const want = Buffer.from(macOf(rec, purpose, bind, key), "hex");
    const got = Buffer.from(rec.mac, "hex");
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

/**
 * A short keyed code for a text: the hex HMAC of `text` under the agent key, domain-separated from the seal's MAC. It is for a value a person
 * types back (a plan's approve code): the code of a text cannot be worked out without the key, so a text cannot be ground offline to share
 * a code with another (a bare hash prefix of 32 bits can). null when there is no key (never creates it). Same limit as every agent-key use:
 * a process that can read the key file can compute it.
 */
export function keyedCode(text, { root, domain = "code" } = {}) {
  const key = readAgentKey(root);
  if (!key) return null;
  return createHmac("sha256", key).update(`ad-agent-code-v1\0${String(domain)}\0${String(text)}`).digest("hex");
}
