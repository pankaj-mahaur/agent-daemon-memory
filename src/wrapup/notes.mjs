// A read-only look at this project's accepted notes in the memory store, for the brief (which notes the
// model may name) and for submit (a proposal that names a note must name a real one of this project).
// Reading only: the status changes of memory-stale and recurring-mistake are apply.mjs's, behind the token.
// The store is loaded when asked for, never at import: a hook that loads this package doesn't open a database.

import { acceptedSql } from "../memory/trust.mjs";
import { sha256 } from "./util.mjs";

async function handleFor(cwd) {
  try {
    const ep = await import("../memory/episodic.mjs");
    const handle = await ep.db();
    return handle ? { handle, slug: ep.projectSlug(cwd) } : null;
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
