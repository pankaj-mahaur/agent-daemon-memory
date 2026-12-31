// Does memory work? (P5.5) The local loop behind ad's "fewer repeated mistakes":
//   recordInjections(handle, …)   the lessons a session was shown (SessionStart,
//                                 prompt recall, the memory tools)
//   classifyCorrection(handle, …) a new correction: does it repeat an accepted lesson
//                                 from an earlier session, and was that lesson shown?
//   mcpCaptureRef()               one id per memory-server process (the server never
//                                 learns the host's session id)
//
// The repeat test: an accepted lesson in the same project (or an accepted
// cross-project one) from an EARLIER session — another capture_ref, or one unknown
// and at least 10 minutes older — matching `exact` (norm_key) or `similar` (one
// of the top FTS hits sharing ≥ 60% of its content words). was_injected:
//   yes      the lesson was shown to this session (memory tools, recall, SessionStart
//            and its memory file)                               → "ineffective"
//   no       the session is a host session and it wasn't shown   → "retrieval miss"
//   unknown  pull or hookless surfaces, where the session can't be tied
// One event per (session, text): the hook path and the digest see the same words.
// Effects, project lessons only (a cross-project lesson isn't changed from one
// project): a similar retrieval miss raises confidence by 0.1 (an exact one is
// reinforced when stored); ineffective repeats in two different sessions ask for
// a memory-reword proposal (the caller writes it: result.reword); unknown changes
// nothing. A pending (agent-recorded) lesson is never touched: only ad review accepts.

import { normKey } from "./sqlite.mjs";
import { learningVisibility } from "./episodic.mjs";
import { acceptedSql, ownWordsAnySql, unreviewedSql } from "./trust.mjs";
import { isStrict } from "./review-mode.mjs";
import { idOfKeys, projectClause, slugOfKeys } from "./projects.mjs";

const EARLIER_MS = 10 * 60 * 1000;
const SIMILAR = 0.6;
const STOP = new Set("the a an and or but of to in on for with is are was were be been it this that these those use uses using not no do does don't we you our your my its at by as from into than then so if when".split(" "));
const PROCESS_REF = `proc:${process.pid}-${Date.now().toString(36)}`;

/** The capture ref of this memory-server process. */
export const mcpCaptureRef = () => PROCESS_REF;
/** A host session id (hooks), as opposed to a per-process ref or nothing. */
export const isSessionRef = (ref) => typeof ref === "string" && ref !== "" && !ref.startsWith("proc:");

/** Content words, lowercased: the comparison behind "similar". */
export function contentWords(text) {
  return new Set((String(text ?? "").toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) ?? []).filter((w) => !STOP.has(w)));
}
export function jaccard(a, b) {
  const A = contentWords(a);
  const B = contentWords(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

// Words that name where a correction applies, not what it says ("here", "this project").
const SCOPE_WORDS = new Set(["here", "project", "repo", "repository", "codebase", "this", "that"]);
// Words that flip what follows them in their clause: "use yarn, not npm" isn't "use npm, not yarn".
const NEGATIONS = new Set(["not", "no", "never", "dont", "avoid", "instead", "without", "stop"]);
const SAME_JACCARD = 0.8;
const SAME_WITH_LESSON = 0.6;
const SUBSET_MIN = 3;

/** Content words with their polarity: word → "+" or "-" (after a negation in its clause). */
export function polarWords(text) {
  const out = new Map();
  const clauses = String(text ?? "").toLowerCase().replace(/n['’]t\b/g, " not").replace(/\bdon['’]?t\b/g, " not").split(/[,;.!?]|\bbut\b/);
  for (const clause of clauses) {
    let neg = false;
    for (const w of clause.match(/[\p{L}\p{N}_]+/gu) ?? []) {
      if (NEGATIONS.has(w)) {
        neg = true;
        continue;
      }
      if (w.length < 3 || STOP.has(w) || SCOPE_WORDS.has(w)) continue;
      const p = neg ? "-" : "+";
      // A word both ways in one text: neither side decides it.
      out.set(w, out.has(w) && out.get(w) !== p ? "?" : p);
    }
  }
  return out;
}

/**
 * Two captures of one correction (the prompt hook's, the digest's, a record tool's)? Never
 * when a shared word is wanted in one and refused in the other. Otherwise: one says nothing
 * the other doesn't (its side has at least 3 words), or they overlap strongly, or fairly and
 * repeat the same lesson. "never push to main" vs "never merge to main" stay two.
 */
export function sameCorrection(a, b, { matchedA = null, matchedB = null } = {}) {
  const A = polarWords(a);
  const B = polarWords(b);
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const [w, p] of A) {
    if (!B.has(w)) continue;
    if (B.get(w) !== p) return false;
    both++;
  }
  const small = Math.min(A.size, B.size);
  if (both === small && small >= SUBSET_MIN) return true;
  const j = both / (A.size + B.size - both);
  return j >= SAME_JACCARD || (j >= SAME_WITH_LESSON && matchedA != null && matchedA === matchedB);
}

/** Tie a correction event to the note it came with (a new note exists only after its event). */
export function attachEventNote(handle, eventId, learningId) {
  if (!eventId || learningId == null) return;
  try {
    handle.run("UPDATE correction_events SET learning_id = ? WHERE id = ? AND learning_id IS NULL", [Number(learningId), eventId]);
  } catch {
    // a store without the column: the event stays without its note
  }
}

/**
 * What one capture path recorded as corrections: in one session (captureRef) or in this
 * project since `since`. → [{text, matched}]: the note each event came with and the lesson
 * a repeat matched. correction_events keeps only a hash of the words, so the text comes
 * from learnings.
 */
export function recordedCorrections(handle, { keys, source, captureRef = null, since = null }) {
  const c = projectClause("", keys ?? []);
  const where = captureRef ? "capture_ref = ?" : `julianday(ts) >= julianday(?) AND ${c.sql}`;
  const params = [source, ...(captureRef ? [captureRef] : [since, ...c.params])];
  let events;
  try {
    events = handle.all(`SELECT matched_learning_id AS m, learning_id AS n FROM correction_events WHERE source = ? AND ${where}`, params);
  } catch {
    try {
      events = handle.all(`SELECT matched_learning_id AS m, NULL AS n FROM correction_events WHERE source = ? AND ${where}`, params);
    } catch {
      return [];
    }
  }
  const text = (id) => (id ? handle.get("SELECT text FROM learnings WHERE id = ?", [id])?.text : null);
  const out = [];
  for (const e of events) {
    const m = text(e.m);
    if (m) out.push({ text: m, matched: e.m });
    const n = e.n !== e.m ? text(e.n) : null;
    if (n) out.push({ text: n, matched: e.m ?? null });
  }
  return out;
}

/** Did `source` already record this correction? (Classifying again would count it twice.) */
export function alreadyRecorded(handle, { keys, text, source, captureRef = null, since = null, now = Date.now() }) {
  const done = recordedCorrections(handle, { keys, source, captureRef, since });
  if (!done.length) return false;
  const m = findRepeat(handle, { keys, text, captureRef, now })?.row.id ?? null;
  return done.some((d) => sameCorrection(text, d.text, { matchedA: m, matchedB: d.matched }));
}

/** Record that `ids` were shown to a session. Never throws. */
export function recordInjections(handle, { captureRef, keys, projectKey, ids, surface, host = null }) {
  if (!handle || !ids?.length) return;
  // keys (a reader's project keys) give the slug and the project id (P7.1a).
  const slug = keys ? slugOfKeys(keys) : projectKey || null;
  const projectId = keys ? idOfKeys(keys) : null;
  try {
    handle.transaction(() => {
      for (const id of new Set(ids)) handle.run("INSERT INTO injections (capture_ref, project_slug, project_id, learning_id, surface, host) VALUES (?, ?, ?, ?, ?, ?)", [captureRef || null, slug, projectId, id, surface, host]);
    });
  } catch {
    // telemetry: a missing table (older store) or a busy one never fails a read
  }
}

// A memory-file line as ad writes it: "- **<type>** (conf 0.NN): <text>  _tags: …_".
const FILE_LINE = /^-\s+\*\*[a-z]+\*\*\s+\(conf\s+\d+(?:\.\d+)?\)\s*:\s*(.+?)(?:\s{2}_tags:.*_)?\s*$/;

/** The text of each lesson line in a memory file (activeContext.md). */
export function memoryFileLessons(content) {
  const out = [];
  for (const line of String(content ?? "").split(/\r?\n/)) {
    const m = FILE_LINE.exec(line);
    if (m) out.push(m[1]);
    if (out.length >= 300) break;
  }
  return out;
}

/** Ids of this project's accepted lessons that a memory file shows (matched by norm_key). */
export function lessonIdsInFile(handle, keys, content) {
  const nks = [...new Set(memoryFileLessons(content).map((t) => normKey(t)))];
  if (!handle || !keys?.length || !nks.length) return [];
  try {
    return handle.all(
      `SELECT id FROM learnings WHERE ${acceptedSql()} AND project_slug IN (${keys.map(() => "?").join(",")}) AND norm_key IN (${nks.map(() => "?").join(",")})`,
      [...keys, ...nks]
    ).map((r) => r.id);
  } catch {
    return [];
  }
}

/** Replace a lesson's line text in a memory file; → the new content, or null when it isn't there. */
export function rewordInFile(content, oldText, newText) {
  const nk = normKey(oldText);
  let hit = false;
  const out = String(content ?? "").split(/(\r?\n)/).map((part) => {
    const m = FILE_LINE.exec(part);
    if (!m || normKey(m[1]) !== nk) return part;
    hit = true;
    // Only the text after "(conf …):", never the type before it.
    const at = part.indexOf(m[1], part.indexOf("):") + 2);
    return part.slice(0, at) + newText + part.slice(at + m[1].length);
  });
  return hit ? out.join("") : null;
}

/** Drop a lesson's lines from a memory file, with the `  > evidence` lines under them; → the new content, or null when it isn't there. */
export function dropFromFile(content, text) {
  const nk = normKey(text);
  const lines = String(content ?? "").split(/(?<=\n)/);
  const kept = [];
  let dropping = false;
  for (const line of lines) {
    const bare = line.replace(/\r?\n$/, "");
    const m = FILE_LINE.exec(bare);
    if (m) dropping = normKey(m[1]) === nk;
    else if (!/^ {2}> /.test(bare)) dropping = false;
    if (!dropping) kept.push(line);
  }
  return kept.length === lines.length ? null : kept.join("");
}

// What the user has said before, as candidates for a repeat: the reviewed notes, and (unless the user reviews first) the unreviewed ones in
// their own words. A note that an agent wrote and nobody reviewed is no earlier word of the user's.
function candidates(handle, keys) {
  const vis = learningVisibility("l", keys, "any");
  const said = isStrict(handle) ? acceptedSql("l") : `(${acceptedSql("l")} OR (${unreviewedSql("l")} AND ${ownWordsAnySql("l")}))`;
  return { sql: `${said} AND (l.project_slug IS NOT NULL OR l.global_accepted_at IS NOT NULL) AND ${vis.sql}`, params: vis.params };
}

function earlier(row, captureRef, now) {
  const ref = row.capture_ref ?? row.session_id ?? null;
  if (ref && captureRef) return ref !== captureRef;
  return now - Date.parse(String(row.created_at).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(row.created_at) ? "" : "Z")) >= EARLIER_MS;
}

/**
 * The note that a correction repeats, or null: {row, kind}. A reviewed note comes before the unreviewed copy that an earlier repeat of it
 * left (else its own count would stop at one), then the same words before similar ones, then the oldest.
 */
export function findRepeat(handle, { keys, text, captureRef, now = Date.now() }) {
  const c = candidates(handle, keys);
  const nk = normKey(text);
  const cols = `l.id, l.text, l.capture_ref, l.session_id, l.created_at, ${acceptedSql("l")} AS reviewed`;
  const exact = handle.all(`SELECT ${cols} FROM learnings l WHERE l.norm_key = ? AND ${c.sql} ORDER BY reviewed DESC, l.id`, [nk, ...c.params]);
  const hit = exact.find((r) => earlier(r, captureRef, now));
  const same = hit ? { row: hit, kind: "exact" } : null;
  if (hit?.reviewed) return same;
  // The longest few content words: a cheap stand-in for the rarest, so a hook
  // doesn't rank every row of a large store. The first hits that pass win.
  const words = [...contentWords(text)].sort((a, b) => b.length - a.length).slice(0, 6);
  if (!words.length) return same;
  let tops = [];
  try {
    tops = handle.all(
      `SELECT ${cols} FROM learnings_fts JOIN learnings l ON l.id = learnings_fts.rowid
        WHERE learnings_fts MATCH ? AND ${c.sql} ORDER BY bm25(learnings_fts) LIMIT 5`,
      [words.map((w) => `"${w.replace(/"/g, '""')}"`).join(" OR "), ...c.params]
    );
  } catch {
    return same;
  }
  const like = tops.filter((t) => jaccard(t.text, text) >= SIMILAR && earlier(t, captureRef, now));
  const top = like.find((t) => t.reviewed) ?? (same ? null : like[0]);
  return top ? { row: top, kind: "similar" } : same;
}

/**
 * Classify a new correction and record its event; apply the effects.
 * @returns {{repeat: boolean, kind?: string, learningId?: number, wasInjected?: string, reword?: boolean, eventId?: number}}
 */
export function classifyCorrection(handle, { keys, text, captureRef = null, source, host = null, now = Date.now(), learningId = null }) {
  if (!handle || !keys?.length) return { repeat: false };
  try {
    // One correction, one event: the hook path and the session's digest both see
    // the same words, and an agent may record the same text twice.
    if (captureRef && handle.get("SELECT 1 AS x FROM correction_events WHERE capture_ref = ? AND norm_key = ? LIMIT 1", [captureRef, normKey(text)])) return { repeat: false, duplicate: true };
    const found = findRepeat(handle, { keys, text, captureRef, now });
    // The digest may paraphrase what the hook stored: one session repeats a lesson once.
    if (found && captureRef && handle.get("SELECT 1 AS x FROM correction_events WHERE capture_ref = ? AND matched_learning_id = ? LIMIT 1", [captureRef, found.row.id])) return { repeat: false, duplicate: true };
    let wasInjected = null;
    if (found) {
      const shown = captureRef && handle.get("SELECT 1 AS x FROM injections WHERE capture_ref = ? AND learning_id = ? LIMIT 1", [captureRef, found.row.id]);
      wasInjected = shown ? "yes" : isSessionRef(captureRef) ? "no" : "unknown";
    }
    const vals = [new Date(now).toISOString(), captureRef, slugOfKeys(keys), idOfKeys(keys), normKey(text), source ?? null, found?.row.id ?? null, found?.kind ?? null, wasInjected, host];
    let eventId;
    try {
      eventId = Number(handle.run("INSERT INTO correction_events (ts, capture_ref, project_slug, project_id, norm_key, source, matched_learning_id, match_kind, was_injected, host, learning_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [...vals, learningId]).lastInsertRowid);
    } catch (e) {
      // A store not migrated yet (hooks never migrate): the event without its note.
      if (!/learning_id/.test(String(e?.message))) throw e;
      eventId = Number(handle.run("INSERT INTO correction_events (ts, capture_ref, project_slug, project_id, norm_key, source, matched_learning_id, match_kind, was_injected, host) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", vals).lastInsertRowid);
    }
    if (!found) return { repeat: false, eventId };
    let reword = false;
    // A cross-project lesson isn't changed from one project (its feedback is per project too).
    const projectRow = handle.get("SELECT project_slug FROM learnings WHERE id = ?", [found.row.id])?.project_slug != null;
    if (wasInjected === "no" && found.kind === "similar" && projectRow) {
      // Not shown when it mattered: rank it higher (accepted lessons only). An exact
      // repeat is already reinforced when the words are stored.
      handle.run("UPDATE learnings SET confidence = MIN(0.95, confidence + 0.1) WHERE id = ? AND status = 'active'", [found.row.id]);
    } else if (wasInjected === "yes" && projectRow) {
      // Shown and still repeated, in two different sessions: the wording isn't working.
      const n = handle.get("SELECT COUNT(DISTINCT capture_ref) AS n FROM correction_events WHERE matched_learning_id = ? AND was_injected = 'yes'", [found.row.id]).n;
      if (n === 2 && handle.get("SELECT COUNT(*) AS n FROM correction_events WHERE matched_learning_id = ? AND was_injected = 'yes' AND capture_ref = ?", [found.row.id, captureRef]).n === 1) reword = true;
    }
    return { repeat: true, kind: found.kind, learningId: found.row.id, wasInjected, reword, eventId };
  } catch {
    return { repeat: false };
  }
}
