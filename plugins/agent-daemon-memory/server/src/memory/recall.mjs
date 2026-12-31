// The recall core's store adapter (MCP launch plan L6, design decisions 2, 4, 5, 6):
// which rows recall may serve, as the pure ranker (recall-rank.mjs) sees them.
//
//   - this project's accepted and forget-requested notes, and its notes nobody reviewed yet
//     (recallSql); accepted ones only when the user chose review-first (strict);
//   - prompt recall and the recall command add global accepted notes;
//   - a note's age comes from created_at, or accepted_at when later (only the review
//     service writes it) — never last_verified_at or last_retrieved_at, which
//     model-callable tools move, and never a repeat count, which re-writes bump;
//     supersession compares created_at alone (`written`);
//   - a note is sent every session when it is provisional, or from the user's own
//     words (`own`) and written or accepted in the last 14 days.
// Nothing here writes.

import { ACCEPTED_STATUSES, recallSql, pendingSql, statusSql, provisionalSql, ownWordsAnySql } from "./trust.mjs";
import { learningVisibility } from "./episodic.mjs";
import { isStrict } from "./review-mode.mjs";

export const RECENT_DAYS = 14;
export const PREFILTER_ABOVE = 1500;
export const PREFILTER_TOP = 300;
const DAY = 86_400_000;
const OWN_SQL = ownWordsAnySql("l");

const later = (a, b) => {
  const ta = Date.parse(iso(a) ?? "");
  const tb = Date.parse(iso(b) ?? "");
  if (!Number.isFinite(tb) || (Number.isFinite(ta) && ta >= tb)) return a ?? null;
  return b;
};
// SQLite's CURRENT_TIMESTAMP ("2026-11-08 10:00:00") is UTC without a zone.
const iso = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}Z` : s);

/**
 * Is an old note a piece broken out of a sentence? The first versions cut notes out of an answer's text by pattern and kept things such as
 * "being a query", "don't Commit" or "the port lives in `config". Only for notes nobody has looked at since (accepted_by "legacy", set once at the upgrade): what is written today is whole.
 * They stay in the store and memory_search finds them; recall doesn't push them at anyone.
 */
export function isFragment(text) {
  const s = String(text ?? "").trim();
  const words = s.split(/\s+/);
  if (words.length < 4) return true;
  // The cut fell inside `code` or **bold**.
  if ((s.match(/`/g)?.length ?? 0) % 2 || (s.match(/\*\*/g)?.length ?? 0) % 2) return true;
  // "don't" put before a sentence that has nothing to do with it.
  if (/^don't [^a-z\s]/.test(s)) return true;
  if (/(?:[,(\u2013\u2014-]|\b(?:the|a|an|and|or|of|to|for|with|in|on|is|are|that))$/i.test(s)) return true;
  // It starts in the middle and is too short to say something: no rule, no fact.
  return /^[a-z]/.test(s) && words.length < 8 && !/^(?:use|never|always|don't|do not|run|keep|prefer|avoid|commit|push|add|write|set|put|check|ask|test|call|read|only|when|if|before|after)\b/.test(s);
}

/**
 * The rows recall may serve, shaped for the ranker:
 *   {id, text, evidence, status, created, written, own, standing, provenance, global}
 * @param {object} handle  an open store
 * @param {string[]} keys  the reader's project keys (memory/scope.mjs)
 * @param {{now?: number, global?: boolean, ftsQuery?: string|null}} [opts]
 *   global: add global accepted notes (prompt recall, the recall command); ftsQuery: the
 *   FTS prefilter's terms, used only above PREFILTER_ABOVE rows (without one — no repo
 *   context — the newest PREFILTER_TOP)
 */
export function recallRows(handle, keys, { now = Date.now(), global = false, ftsQuery = null } = {}) {
  if (!handle || !Array.isArray(keys) || !keys.length) return [];
  const strict = isStrict(handle);
  const vis = learningVisibility("l", keys, "project");
  const cols = `l.id, l.text, l.evidence, ${statusSql("l")} AS status, ${provisionalSql("l")} AS prov, l.created_at, l.status_at, l.provenance, l.origin, l.accepted_at, l.accepted_by, ${OWN_SQL} AS own`;
  const params = [...vis.params];
  const where = `${recallSql("l", { strict })} AND ${vis.sql}`;
  const total = handle.get(`SELECT COUNT(*) AS n FROM learnings l WHERE ${where}`, params)?.n ?? 0;
  let rows;
  if (total > PREFILTER_ABOVE) {
    // Bounded: the best FTS matches (or, with no context, the newest notes) plus every
    // note that could be sent every session (own words, provisional), newest first.
    const best = ftsQuery
      ? handle.all(`SELECT l.id FROM learnings_fts JOIN learnings l ON l.id = learnings_fts.rowid WHERE learnings_fts MATCH ? AND ${where} ORDER BY bm25(learnings_fts) LIMIT ${PREFILTER_TOP}`, [ftsQuery, ...params]).map((r) => r.id)
      : handle.all(`SELECT l.id FROM learnings l WHERE ${where} ORDER BY COALESCE(l.accepted_at, l.created_at) DESC LIMIT ${PREFILTER_TOP}`, params).map((r) => r.id);
    const stand = handle.all(`SELECT l.id FROM learnings l WHERE ${where} AND (${OWN_SQL} OR ${provisionalSql("l")}) ORDER BY COALESCE(l.accepted_at, l.created_at) DESC LIMIT 100`, params).map((r) => r.id);
    const ids = [...new Set([...best, ...stand])];
    rows = ids.length ? handle.all(`SELECT ${cols} FROM learnings l WHERE l.id IN (${ids.map(() => "?").join(",")}) AND ${where}`, [...ids, ...params]) : [];
  } else {
    rows = handle.all(`SELECT ${cols} FROM learnings l WHERE ${where}`, params);
  }
  // A note the user asked to remove (an older version only marked it) is not in use while nobody reviewed it.
  const asked = markedIds(handle);
  if (asked.size) rows = rows.filter((r) => ACCEPTED_STATUSES.includes(r.status) || !asked.has(r.id));
  if (global) {
    const g = learningVisibility("l", keys, "global");
    rows = rows.concat(handle.all(`SELECT ${cols} FROM learnings l WHERE ${recallSql("l", { strict: true })} AND ${g.sql} ORDER BY COALESCE(l.accepted_at, l.created_at) DESC LIMIT ${PREFILTER_TOP}`, g.params).map((r) => ({ ...r, global: true })));
  }
  rows = rows.filter((r) => r.accepted_by !== "legacy" || !isFragment(r.text));
  const recentFrom = now - RECENT_DAYS * DAY;
  return rows.map((r) => {
    const since = Date.parse(iso(r.accepted_at ?? r.created_at) ?? "");
    const own = Boolean(r.own) && !r.global;
    const recent = !r.global && (Boolean(r.prov) || (own && Number.isFinite(since) && since >= recentFrom));
    return {
      id: r.id,
      text: r.text,
      evidence: r.evidence,
      status: r.status,
      created: iso(later(r.created_at, r.accepted_at)),
      written: iso(r.created_at),
      own,
      provenance: r.provenance ?? null,
      standing: recent,
      global: Boolean(r.global),
    };
  });
}

function markedIds(handle) {
  try {
    return new Set(handle.all("SELECT DISTINCT learning_id AS id FROM events WHERE kind = 'marked'").map((r) => r.id));
  } catch {
    return new Set(); // a store without the events table
  }
}

/** How many notes nobody reviewed in this project: the same rows as pendingRows, uncapped. */
export function pendingCount(handle, keys) {
  if (!handle || !Array.isArray(keys) || !keys.length) return 0;
  const vis = learningVisibility("l", keys, "project");
  return handle.get(`SELECT COUNT(*) AS n FROM learnings l WHERE ${pendingSql("l")} AND l.accepted_by IS NULL AND ${vis.sql}`, vis.params)?.n ?? 0;
}

/** This project's pending notes, newest first (under review-first they are saved but not in use: the recall command lists them). */
export function pendingRows(handle, keys, { limit = 200 } = {}) {
  if (!handle || !Array.isArray(keys) || !keys.length) return [];
  const vis = learningVisibility("l", keys, "project");
  return handle
    .all(`SELECT l.id, l.text, l.evidence, l.origin, ${statusSql("l")} AS status, l.created_at FROM learnings l WHERE ${pendingSql("l")} AND l.accepted_by IS NULL AND ${vis.sql} ORDER BY l.created_at DESC LIMIT ${limit}`, vis.params)
    .map((r) => ({ id: r.id, text: r.text, evidence: r.evidence, status: "pending", created: iso(r.created_at) }));
}
