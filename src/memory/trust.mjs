// The trust model (MCP launch plan 02 §2): the one definition of an accepted note.
//
// A note is accepted when the review service accepted it (accepted_by 'review') or it
// was accepted before schema v5 (accepted_by 'legacy', backfilled once at the upgrade).
// The stored status stays 'active' for accepted notes, so older ad (3.1.0), which reads
// status = 'active', still serves them. Older ad names its own columns on insert, so a
// row it adds after the upgrade has accepted_by NULL and reads as pending here.
//
//   pending           not reviewed (the default for every writer). In use in its own project at
//                     once: the user's typed words as they are, any other note tagged "unreviewed"
//                     (recallSql). Never a rule, never global, never exported or synced
//   provisional       a typed correction on an allow-listed host: recalled like a pending one (L5)
//   active            accepted (with accepted_by set)
//   forget-requested  an accepted note the agent asked to forget: still recalled and
//                     enforced until the user decides in review
//   hidden            a provisional or pending note the user or the agent hid (purged later)
//   quarantined       held back by the screen

export const ACCEPTED_STATUSES = Object.freeze(["active", "forget-requested"]);

const prefix = (alias) => (alias ? `${alias}.` : "");

/** SQL: the row is an accepted note (served, enforceable). */
export function acceptedSql(alias = "") {
  const a = prefix(alias);
  return `(${a}status IN ('active', 'forget-requested') AND ${a}accepted_by IS NOT NULL)`;
}

/** SQL: the row is not reviewed: pending, or 'active' without an acceptance (an older writer's). */
export function pendingSql(alias = "") {
  const a = prefix(alias);
  return `(${a}status = 'pending' OR (${a}status = 'active' AND ${a}accepted_by IS NULL))`;
}

/** SQL for a row's status as readers report it: an unaccepted 'active' row reads 'pending'. */
export function statusSql(alias = "") {
  const a = prefix(alias);
  return `(CASE WHEN ${a}status = 'active' AND ${a}accepted_by IS NULL THEN 'pending' ELSE ${a}status END)`;
}

// ── L5 (design decision 16): one predicate per surface, none of them serves an
// unreviewed note anywhere but recall in its own project.

/** SQL: a provisional note (a first-party typed correction, recalled tagged, project-only). */
export function provisionalSql(alias = "") {
  const a = prefix(alias);
  return `(${a}status = 'provisional' AND ${a}accepted_by IS NULL)`;
}

/**
 * SQL: a note nobody reviewed that its own project may use at once: pending or provisional,
 * in a project, and not held back by the screen. Judged when it is read, so the notes an
 * older version left waiting follow the same rule and nothing in the store has to change.
 */
export function unreviewedSql(alias = "") {
  const a = prefix(alias);
  return `((${pendingSql(alias)} OR ${provisionalSql(alias)}) AND ${a}accepted_by IS NULL AND ${a}project_slug IS NOT NULL AND ${a}quarantine_reason IS NULL AND NOT ${flaggedSql(alias)})`;
}

/**
 * SQL: a user fact nobody reviewed that its own project may use at once: unreviewedSql for user_facts, which names its
 * projects in lists (the caller adds the project scope: episodic.mjs factVisibility) and has no applied_to mark.
 */
export function unreviewedFactSql(alias = "") {
  const a = prefix(alias);
  return `(${pendingSql(alias)} AND ${a}accepted_by IS NULL AND ${a}quarantine_reason IS NULL)`;
}

/** The tag a user fact carries, or null: an accepted one, or the user's own typed words, carries none. As tagOf, by provenance: a row that only claims the user (origin) is tagged. */
export const factTagOf = (row) => (row?.status === "pending" && !OWN_WORDS.has(row.provenance) ? "unreviewed" : null);

/**
 * SQL for a row's origin as readers judge it. An unaccepted row that came through the journal or a digest says "user" on the
 * writer's word only (any process can append a journal line), so it reads "unknown" and gets the full screen.
 */
export function originSql(alias = "") {
  const a = prefix(alias);
  return `(CASE WHEN ${a}origin = 'user' AND ${a}accepted_by IS NULL AND COALESCE(${a}provenance, '') NOT IN ('user-prompt', 'prompt', 'user-cli') THEN 'unknown' ELSE ${a}origin END)`;
}

/**
 * SQL: what recall may serve (L6): accepted (forget-requested included, tagged), plus this
 * project's unreviewed notes. The caller adds the project scope, and passes strict when the
 * user chose review-first (`config review strict`): then accepted notes only.
 */
export function recallSql(alias = "", { strict = false } = {}) {
  return strict ? acceptedSql(alias) : `(${acceptedSql(alias)} OR ${unreviewedSql(alias)})`;
}

/** SQL: the guards snapshot's rules come from these (L7): accepted, forget-requested kept, never an unreviewed note. */
export const guardSourceSql = (alias = "") => acceptedSql(alias);

/** SQL: a NEW rule may be proposed only from an accepted, active note (L7). */
export function ruleProposalSql(alias = "") {
  const a = prefix(alias);
  return `(${a}status = 'active' AND ${a}accepted_by IS NOT NULL)`;
}

/** SQL: may leave this machine through rule sync (02 §2.3): accepted, project, the user's own words. */
export function syncEligibleSql(alias = "") {
  const a = prefix(alias);
  return `(${acceptedSql(alias)} AND ${a}project_slug IS NOT NULL AND ${a}provenance IN ('user-prompt', 'user-cli'))`;
}

/** SQL: what `learnings export` (L8) may write: accepted notes only. */
export const exportableSql = (alias = "") => acceptedSql(alias);

/** SQL: held back — status quarantined, or an older writer's pending row marked quarantined in applied_to. */
export function flaggedSql(alias = "") {
  const a = prefix(alias);
  return `(${a}status = 'quarantined' OR COALESCE(${a}applied_to, '') LIKE 'quarantined%')`;
}

/**
 * SQL: what the review checklist may accept (L5 decision 11): pending or provisional and
 * not held back; with withFlagged (the user confirmed that one flagged row) a held-back
 * row too — never one held back for a secret (held.mjs's rule).
 */
export function reviewableSql(alias = "", { withFlagged = false } = {}) {
  const a = prefix(alias);
  const open = `((${pendingSql(alias)} OR ${provisionalSql(alias)} OR ${a}status = 'quarantined') AND ${a}accepted_by IS NULL)`;
  if (!withFlagged) return `(${open} AND NOT ${flaggedSql(alias)})`;
  return `(${open} AND COALESCE(${a}quarantine_reason, '') NOT LIKE 'secret%')`;
}

/** SQL: not accepted and still open — pending, provisional or held back (what a forget may hide, L5 decision 12). */
export function openSql(alias = "") {
  const a = prefix(alias);
  return `((${pendingSql(alias)} OR ${provisionalSql(alias)} OR ${a}status = 'quarantined') AND ${a}accepted_by IS NULL)`;
}

/** SQL: a note captured from a typed prompt (the checklist's group 1, `forget last`): provenance user-prompt or prompt. */
export function ownWordsSql(alias = "") {
  return `(${prefix(alias)}provenance IN ('user-prompt', 'prompt'))`;
}

/**
 * SQL: the user's own words — a typed prompt (`user-prompt`, `prompt`) or `remember` run
 * in their own terminal (`user-cli`). L6 sends these every session for 14 days, and only own words supersede them.
 */
export function ownWordsAnySql(alias = "") {
  return `(${prefix(alias)}provenance IN ('user-prompt', 'prompt', 'user-cli'))`;
}

const OWN_WORDS = new Set(["user-prompt", "prompt", "user-cli"]);
/** Did the user say it themselves, by the row's provenance? */
export const saidByUser = (provenance) => OWN_WORDS.has(provenance);

/**
 * The tag a recalled note carries (L6), or null: an accepted note, or the user's own typed
 * words (ownWordsAnySql), carries none; any other note nobody reviewed says so.
 */
export function tagOf(row) {
  if (row?.status === "provisional") return "provisional";
  if (row?.status === "pending") return OWN_WORDS.has(row.provenance) ? null : "unreviewed";
  if (row?.status === "forget-requested") return "agent asked to forget";
  return null;
}
