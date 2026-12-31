// A read-only look at this project's notes in the memory store, for the brief (which accepted notes the model may
// name, what the session has saved already) and for submit (a proposal that names a note must name a real one of this
// project; a lesson the store has already is not stored again).
// Reading only: the status changes of memory-stale and recurring-mistake are apply.mjs's, behind the token.
// The store is loaded when asked for, never at import: a hook that loads this package doesn't open a database.

import { acceptedSql, recallSql } from "../memory/trust.mjs";
import { sha256 } from "./util.mjs";

async function handleFor(cwd) {
  try {
    const ep = await import("../memory/episodic.mjs");
    const handle = await ep.db();
    return handle ? { ep, handle, slug: ep.projectSlug(cwd) } : null;
  } catch {
    return null;
  }
}

const row = (r) => ({ id: Number(r.id), text: String(r.text ?? ""), category: r.category ?? null, count: Number(r.observed_count ?? 1) || 1, sha: sha256(String(r.text ?? "")) });

/** Accepted notes of this project by id → Map(id → { id, text, category, count, sha }). Notes of another project are not there. */
export async function notesById(cwd, ids) {
  const want = [...new Set((ids ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
  const out = new Map();
  const h = want.length ? await handleFor(cwd) : null;
  if (!h) return out;
  try {
    const rows = h.handle.all(`SELECT id, text, category, observed_count FROM learnings WHERE project_slug = ? AND ${acceptedSql()} AND id IN (${want.map(() => "?").join(",")})`, [h.slug, ...want]);
    for (const r of rows) out.set(Number(r.id), row(r));
  } catch {
    // an older store
  }
  return out;
}

/** The notes the brief shows: [{id, text, count}] — the ones seen again first, then the newest. */
export async function notesForBrief(cwd, { repeated = 6, recent = 10 } = {}) {
  const h = await handleFor(cwd);
  if (!h) return { repeated: [], recent: [] };
  try {
    const rep = h.handle.all(`SELECT id, text, category, observed_count FROM learnings WHERE project_slug = ? AND ${acceptedSql()} AND observed_count >= 2 ORDER BY observed_count DESC, id DESC LIMIT ?`, [h.slug, repeated]);
    const rec = h.handle.all(`SELECT id, text, category, observed_count FROM learnings WHERE project_slug = ? AND ${acceptedSql()} ORDER BY id DESC LIMIT ?`, [h.slug, recent]);
    return { repeated: rep.map(row), recent: rec.map(row) };
  } catch {
    return { repeated: [], recent: [] };
  }
}

/**
 * What a session has saved already, oldest first: the notes its prompts taught carry its id (capture_ref, memory/capture-prompt.mjs), a
 * digest's rows name it as their session. Only notes in use: one the user removed or the screen held back is not among them.
 */
export async function notesOfSession(cwd, sid, { max = 10 } = {}) {
  const h = sid ? await handleFor(cwd) : null;
  if (!h) return [];
  try {
    const { projectClause, projectIdOf } = await import("../memory/projects.mjs");
    const own = projectClause("", [h.slug, projectIdOf(cwd)]);
    const ref = String(sid);
    return h.handle.all(`SELECT id, text, category, observed_count FROM learnings WHERE ${own.sql} AND (capture_ref = ? OR session_id = ?) AND ${recallSql()} ORDER BY id DESC LIMIT ?`, [...own.params, ref.slice(0, 128), ref, max]).reverse().map(row);
  } catch {
    return [];
  }
}

const GONE = { rejected: "removed by the user before", archived: "removed before", hidden: "removed before", quarantined: "held back before", superseded: "a newer note replaced it" };

/** Why a lesson is not stored: the store has this note already, or the user removed it. null: it is new. */
export async function knownNote(cwd, text) {
  const h = await handleFor(cwd);
  if (!h) return null;
  try {
    const [{ projectIdOf }, { normKey }, { discardedBefore }] = await Promise.all([import("../memory/projects.mjs"), import("../memory/sqlite.mjs"), import("../memory/l5-tables.mjs")]);
    const id = projectIdOf(cwd);
    const nk = normKey(text);
    const same = h.ep.sameNote(h.handle, h.slug, text, nk, id);
    if (same) return GONE[same.status] ?? `already saved as note #${Number(same.id)}`;
    return discardedBefore(h.handle, nk, id, h.slug) ? "removed by the user before" : null;
  } catch {
    return null;
  }
}
