// The skill log's per-session scratch (hash-only): the turn counter, the hash of the last prompt, the fires of the last turns and the one
// miss candidate waiting to be judged. <ad root>/state/packs/skill-log/<session hash>.json, at most 8 KB; a bad or absent file reads as fresh.
// Written only while the log is on (evolve.log=off writes nothing, this included).

import fs from "node:fs";
import path from "node:path";
import { readTextInside, walkInside, writeTextInside } from "../store.mjs";

export const STATE_REL = ["state", "packs", "skill-log"];
const MAX_BYTES = 8 * 1024;
const FRESH = () => ({ v: 1, n: 0, seq: 0, h: null, x: undefined, lastH: null, lastMs: 0, fires: [], pending: null });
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
      fires: Array.isArray(j.fires) ? j.fires.filter((f) => typeof f?.skill === "string" && Number.isInteger(f.n)).slice(-20) : [],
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

/** Remove session files older than `maxAgeMs` (session start does it). → how many went. */
export function sweepState(root, { maxAgeMs = 2 * 86_400_000, now = Date.now() } = {}) {
  let gone = 0;
  try {
    const dir = walkInside(root, STATE_REL, { create: false });
    if (!dir) return 0;
    for (const n of fs.readdirSync(dir)) {
      if (!/^[0-9a-f]{12}\.json$/.test(n)) continue;
      const f = path.join(dir, n);
      try {
        if (now - fs.lstatSync(f).mtimeMs > maxAgeMs) {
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
