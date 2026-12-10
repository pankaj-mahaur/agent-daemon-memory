// Votes and per-skill counts, computed at READ time from the usage log and verify's evidence (packs-2 plan 4.4): nothing is stored.
//
//   a fire with no correction within 3 turns and a green verify run after it, in that session   +1
//   a fire with a correction within 3 turns, or a red verify run after it                       -1
//   anything else (no verify run seen, or no way to tell)                                        0
//
// A deterministic proxy for "did the skill help". It does not read the skill or the work, and a skill fired in a session that ran no
// tests is simply not voted on.

import fs from "node:fs";
import path from "node:path";
import { bareName, sha12 } from "./log.mjs";

export const VOTE_TURNS = 3;
/** A verify run counts for a fire only if it came within this long after it. */
export const VERIFY_WINDOW_MS = 6 * 3600_000;

const blank = () => ({ fires: 0, tool: 0, slash: 0, read: 0, misses: 0, corrections: 0, up: 0, down: 0, net: 0, green: 0, red: 0 });

/**
 * @param {object[]} events   usage log records (readUsage)
 * @param {{session:string, at:number, ok:boolean|null}[]} runs   verify runs (readVerifyRuns), `session` already hashed
 * @returns {Map<string, object>} skill → counts, with `votes` computed per fire
 */
export function computeVotes(events, runs = []) {
  const by = new Map();
  // A skill is counted under its bare name: `user:foo` and `foo` are one.
  const of = (name) => {
    const k = bareName(name);
    if (!by.has(k)) by.set(k, blank());
    return by.get(k);
  };
  const corrs = events.filter((e) => e.k === "corr");
  const seen = new Set();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.k === "miss") {
      of(e.skill).misses++;
      continue;
    }
    if (e.k === "corr") {
      of(e.skill).corrections++;
      continue;
    }
    if (e.k !== "fire") continue;
    const key = `${e.session}|${bareName(e.skill)}|${e.n}`;
    if (e.session && Number.isInteger(e.n) && seen.has(key)) continue;
    seen.add(key);
    const s = of(e.skill);
    s.fires++;
    if (e.src === "tool") s.tool++;
    else if (e.src === "slash") s.slash++;
    else if (e.src === "read") s.read++;
    const corrected = corrs.some((c) => c.session === e.session && bareName(c.skill) === bareName(e.skill) && Number.isInteger(c.n) && Number.isInteger(e.n) && c.n > e.n && c.n - e.n <= VOTE_TURNS);
    const run = runs.find((r) => r.session === e.session && r.ok !== null && r.at >= e.t * 1000 - 1000 && r.at - e.t * 1000 <= VERIFY_WINDOW_MS);
    if (run) run.ok ? s.green++ : s.red++;
    const vote = corrected || (run && run.ok === false) ? -1 : run?.ok === true ? 1 : 0;
    if (vote > 0) s.up++;
    if (vote < 0) s.down++;
    s.net += vote;
  }
  return by;
}

/**
 * Verify's recorded runs for a project (verify/evidence.mjs files), as { session (hashed), at, ok }: ok is true when every technique
 * passed, false when one failed, null when none of them says. Newest 200 files; a file that does not read is skipped.
 */
export function readVerifyRuns({ evidenceDir }) {
  const runs = [];
  let names = [];
  try {
    names = fs.readdirSync(evidenceDir).filter((n) => n.endsWith(".json")).sort().slice(-200);
  } catch {
    return runs;
  }
  for (const n of names) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(evidenceDir, n), "utf8"));
      if (!j?.session || !Number.isFinite(j.at) || !Array.isArray(j.results)) continue;
      const st = j.results.map((r) => String(r?.status));
      runs.push({ session: sha12(j.session), at: j.at, ok: st.includes("fail") ? false : st.length && st.every((x) => x === "pass") ? true : null });
    } catch {
      // skip it
    }
  }
  return runs;
}
