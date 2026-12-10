// The skill log's per-session scratch (hash-only): the turn counter, the hash of the last prompt, the fires of the last turns and the one
// miss candidate waiting to be judged. <ad root>/state/packs/skill-log/<session hash>.json, at most 8 KB; a bad or absent file reads as fresh.
// Written only while the log is on (evolve.log=off writes nothing, this included).

import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { readTextInside, walkInside, writeTextInside } from "../store.mjs";

export const STATE_REL = ["state", "packs", "skill-log"];
const MAX_BYTES = 8 * 1024;
const FRESH = () => ({ v: 1, n: 0, seq: 0, h: null, x: undefined, lastH: null, lastMs: 0, pk: null, fires: [], pending: null });
const HEX12 = /^[0-9a-f]{12}$/;

/** The state of one session (the 12-hex session hash). */
export function readState(root, session) {
  try {
    if (!HEX12.test(session)) return FRESH();
    const r = readTextInside(root, STATE_REL, `${session}.json`, { maxBytes: MAX_BYTES });
    if (!r.ok) return FRESH();
    const j = JSON.parse(r.text);
    if (j?.v !== 1) return FRESH();
    return {
      v: 1,
      n: Number.isInteger(j.n) ? j.n : 0,
      seq: Number.isInteger(j.seq) ? j.seq : 0,
      h: HEX12.test(String(j.h ?? "")) ? j.h : null,
      x: typeof j.x === "string" ? j.x.slice(0, 60) : undefined,
      lastH: HEX12.test(String(j.lastH ?? "")) ? j.lastH : null,
      lastMs: Number.isFinite(j.lastMs) ? j.lastMs : 0,
      pk: typeof j.pk === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(j.pk) ? j.pk : null,
      fires: Array.isArray(j.fires) ? j.fires.filter((f) => typeof f?.skill === "string" && Number.isInteger(f.n)).map((f) => ({ skill: f.skill, n: f.n, seq: f.seq, ...(f.c ? { c: true } : {}) })).slice(-20) : [],
      pending: j.pending && typeof j.pending.skill === "string" && Number.isInteger(j.pending.seq) ? j.pending : null,
    };
  } catch {
    return FRESH();
  }
}

export function writeState(root, session, state) {
  try {
    if (!HEX12.test(session)) return false;
    writeTextInside(root, STATE_REL, `${session}.json`, JSON.stringify({ ...state, fires: state.fires.slice(-20) }), { maxBytes: MAX_BYTES });
    return true;
  } catch {
    return false;
  }
}

/** Remove session files older than `maxAgeMs`, or every one with `all` (the log is off: nothing of it is kept). → how many went. */
export function sweepState(root, { maxAgeMs = 2 * 86_400_000, now = Date.now(), all = false } = {}) {
  let gone = 0;
  try {
    const dir = walkInside(root, STATE_REL, { create: false });
    if (!dir) return 0;
    for (const n of fs.readdirSync(dir)) {
      if (!/^[0-9a-f]{12}\.json$/.test(n)) continue;
      const f = path.join(dir, n);
      try {
        if (all || now - fs.lstatSync(f).mtimeMs > maxAgeMs) {
          fs.rmSync(f, { force: true });
          gone++;
        }
      } catch {}
    }
  } catch {
    // a link or a missing folder: nothing to sweep
  }
  return gone;
}

/** Remove the scratch of one project's sessions (forget): the files whose `pk` is this project's key. → how many went. */
export function forgetState(root, projectKey) {
  let gone = 0;
  try {
    const dir = walkInside(root, STATE_REL, { create: false });
    if (!dir) return 0;
    for (const n of fs.readdirSync(dir)) {
      if (!/^[0-9a-f]{12}\.json$/.test(n)) continue;
      const f = path.join(dir, n);
      try {
        const j = JSON.parse(fs.readFileSync(f, "utf8"));
        if (j?.pk === projectKey) {
          fs.rmSync(f, { force: true });
          gone++;
        }
      } catch {}
    }
  } catch {
    // nothing to forget
  }
  return gone;
}

const SALT_FILE = "skill-log-salt";
const saltCache = new Map();
/**
 * This install's salt for prompt hashes (16 random bytes, made on first use, 0600, under state/packs): a hash of a short prompt cannot be
 * checked against a guess without it. A salt that cannot be read or made hashes with the empty salt for this call (no log is lost for it).
 */
export function installSalt(root) {
  if (saltCache.has(root)) return saltCache.get(root);
  let salt = "";
  try {
    const r = readTextInside(root, ["state", "packs"], SALT_FILE, { maxBytes: 200 });
    if (r.ok && /^[0-9a-f]{32}$/.test(r.text.trim())) salt = r.text.trim();
    else {
      const fresh = randomBytes(16).toString("hex");
      writeTextInside(root, ["state", "packs"], SALT_FILE, fresh, { maxBytes: 200 });
      salt = fresh;
    }
  } catch {
    salt = "";
  }
  saltCache.set(root, salt);
  return salt;
}

/** The 12-hex hash of a prompt, with this install's salt. */
export const promptHash = (root, text) => createHash("sha256").update(`${installSalt(root)}\0${String(text ?? "")}`).digest("hex").slice(0, 12);
