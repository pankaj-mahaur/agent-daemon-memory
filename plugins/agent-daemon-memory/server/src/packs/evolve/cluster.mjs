// Deterministic clustering of the lessons a project keeps coming back to (packs-2 plan 4.4, E1L). Pure: no I/O, no clock of its own, no model.
//
// Items are accepted learnings, `skill-lesson` candidates and corrections: { id, kind, text, session, t }. Two items are near when the Jaccard
// overlap of their word sets is at least NEAR_AT. Items are taken in id order and join the cluster they are nearest to on average (or start a
// new one), so the same input always gives the same clusters.
//
// A cluster is worth a look only when it RECURS: three or more items over two or more sessions inside 30 days. A one-off stays a memory note.
// Its id is `ev-` plus eight hex digits of the sorted member ids, so it is stable while the members are.

import { createHash } from "node:crypto";
import { tokens } from "../trigger-score.mjs";

export const NEAR_AT = 0.3;
export const MIN_ITEMS = 3;
export const MIN_SESSIONS = 2;
export const WINDOW_DAYS = 30;
const DAY = 86_400_000;

export const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / (a.size + b.size - n);
};

const wordsOf = (text) => new Set(tokens(String(text ?? "").slice(0, 600)));

export const clusterId = (members) => `ev-${createHash("sha256").update(members.map((m) => String(m.id)).sort().join("\n")).digest("hex").slice(0, 8)}`;

/**
 * @param {{id:string|number, kind?:string, text:string, session?:string|null, t:number}[]} items   t: ms
 * @returns {{id:string, members:object[], sessions:number, kinds:Record<string,number>, terms:string[], first:number, last:number}[]}
 *   only the clusters that recur, largest first (then newest, then id)
 */
export function clusterItems(items, { now = Date.now(), windowDays = WINDOW_DAYS, minItems = MIN_ITEMS, minSessions = MIN_SESSIONS, nearAt = NEAR_AT } = {}) {
  const cutoff = now - windowDays * DAY;
  const live = (Array.isArray(items) ? items : [])
    .filter((x) => x && typeof x.text === "string" && x.text.trim() && Number.isFinite(x.t) && x.t >= cutoff && x.t <= now + DAY)
    .map((x) => ({ ...x, id: String(x.id), words: wordsOf(x.text) }))
    .filter((x) => x.words.size >= 2)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const groups = [];
  for (const it of live) {
    let best = null;
    for (const g of groups) {
      const mean = g.members.reduce((s, m) => s + jaccard(it.words, m.words), 0) / g.members.length;
      if (mean >= nearAt && (!best || mean > best.mean)) best = { g, mean };
    }
    if (best) best.g.members.push(it);
    else groups.push({ members: [it] });
  }
  const out = [];
  for (const g of groups) {
    const sessions = new Set(g.members.map((m) => m.session).filter(Boolean));
    if (g.members.length < minItems || sessions.size < minSessions) continue;
    const freq = new Map();
    for (const m of g.members) for (const w of m.words) freq.set(w, (freq.get(w) ?? 0) + 1);
    const terms = [...freq.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 6).map(([w]) => w);
    const kinds = {};
    for (const m of g.members) kinds[m.kind ?? "learning"] = (kinds[m.kind ?? "learning"] ?? 0) + 1;
    const members = g.members.map(({ words: _w, ...m }) => m);
    out.push({ id: clusterId(members), members, sessions: sessions.size, kinds, terms, first: Math.min(...members.map((m) => m.t)), last: Math.max(...members.map((m) => m.t)) });
  }
  return out.sort((a, b) => b.members.length - a.members.length || b.last - a.last || (a.id < b.id ? -1 : 1));
}
