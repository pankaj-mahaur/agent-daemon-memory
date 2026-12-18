// The handoff record (packs-2 plan 4.2, decision D1): one record per worktree, branch and session end, holding facts the plugin
// collected (branch, HEAD, changed files, the last verify verdict, failing test names, the open plan step) and no model text.
// `notes` exists only after the user reviewed a wrap-up proposal (review.mjs seals it); a draft never has any.
//
//   <ad root>/memory/handoffs/<projectKey>/<key>-<id>.json        key = sha256(commonDir | worktree | branch)[:16]
//
// Written and read through packs/store.mjs (links refused, 0600, atomic, an agent-seal MAC bound to the place): a record whose
// MAC fails reads as absent, and the reader says "integrity check failed". Expiry is lazy (on read and write, never at SessionEnd):
// shown at session start for 3 days, readable through handoff_get for 7, deleted after 30, at most 5 per key, `pinned` survives.
// Node built-ins, the store and the scrubber: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { RECORD_STORES, StoreRefusal, listRecords, readRecordChecked, readTextInside, walkInside, writeRecord } from "../store.mjs";
import { holdsSecret, scrub } from "../../wrapup/scrub.mjs";

export const HANDOFF_STORE = "handoffs";
export const HANDOFF_FORMAT = 1;
export const SOURCES = Object.freeze(["stop", "precompact", "brief", "typed"]);
export const HOSTS = Object.freeze(["claude", "codex", "other"]);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The line at session start is shown for this long; after it only `handoff_get` and the CLI see the record. */
export const SOFT_HIDE_MS = 3 * DAY;
export const EXPIRE_MS = 7 * DAY;
export const DELETE_MS = 30 * DAY;
/** A handoff younger than this (and not diverged) is the only one a `clear` start keeps. */
export const FRESH_MS = 12 * HOUR;
export const MAX_PER_KEY = 5;
export const MAX_PINNED = 3;

export const LIMITS = Object.freeze({ files: 12, failing: 5, name: 120, path: 200, cmd: 200, planText: 160, next: 200, blockers: 5, decisions: 5, deadEnds: 3, item: 200 });

const SESSION_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const HEX_RE = /^[0-9a-f]{40,64}$/;
const VERDICT_RE = /^[a-z][a-z-]{0,15}$/;
const STRIP = /[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu;

export class HandoffRefusal extends Error {
  constructor(reason) {
    super(`handoff: ${reason}`);
    this.name = "HandoffRefusal";
    this.reason = reason;
  }
}
const refuse = (reason) => {
  throw new HandoffRefusal(reason);
};

/** One line of free text: control and format characters out, secrets and personal data scrubbed, capped. */
export function oneLineText(value, max) {
  const t = String(value ?? "").replace(STRIP, " ").replace(/\s+/g, " ").trim();
  if (!t) return "";
  return scrub(t.slice(0, max * 2), { max }).text.replace(/\s+/g, " ").trim().slice(0, max);
}

const intOr = (v, lo, hi, dflt = null) => (Number.isInteger(v) && v >= lo && v <= hi ? v : dflt);
const strOrNull = (v, max) => {
  const t = oneLineText(v, max);
  return t || null;
};
/** A short hash of a value as it really is (before the scrubber changed a home folder or an e-mail address in it): what matching compares. */
export const hashOf = (v) => (typeof v === "string" && v ? createHash("sha256").update(v).digest("hex").slice(0, 32) : null);
const hexOrNull = (v) => (typeof v === "string" && HEX_RE.test(v) ? v : null);
const pathList = (v) => (Array.isArray(v) ? [...new Set(v.map((p) => oneLineText(p, LIMITS.path)).filter(Boolean))].slice(0, LIMITS.files) : []);

/** The facts a draft keeps, cleaned and capped. Unknown fields are dropped; a field of the wrong shape reads as "not recorded". */
export function cleanFacts(raw) {
  const f = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const v = f.verify && typeof f.verify === "object" ? f.verify : null;
  const verify = v && typeof v.verdict === "string" && VERDICT_RE.test(v.verdict)
    ? { verdict: v.verdict, cmd: strOrNull(v.cmd, LIMITS.cmd), cwd: strOrNull(v.cwd, LIMITS.path), treeHash: hexOrNull(v.treeHash), at: intOr(v.at, 1, 8.64e15) }
    : null;
  const failing = (Array.isArray(f.failing) ? f.failing : [])
    .map((x) => oneLineText(typeof x === "string" ? x : x?.name, LIMITS.name))
    .filter(Boolean)
    .slice(0, LIMITS.failing)
    .map((name) => ({ name })); // names only: never a command, never output
  const ps = f.planStep && typeof f.planStep === "object" ? f.planStep : null;
  const planStep = ps && intOr(ps.index, 0, 999) !== null && intOr(ps.total, 1, 999) !== null
    ? { id: strOrNull(ps.id, 64), index: ps.index, total: ps.total, text: strOrNull(ps.text, LIMITS.planText) }
    : null;
  return {
    head: hexOrNull(f.head),
    branch: strOrNull(f.branch, LIMITS.path),
    // The text fields are scrubbed (a repository under the home folder reads `~/proj/.git`, a branch with an address reads `[email]`), so
    // matching never compares them: it compares these hashes of the real values.
    branchHash: hashOf(f.branch),
    commonDirHash: hashOf(f.commonDir),
    dirtyHash: hexOrNull(f.dirtyHash),
    fileCount: intOr(f.fileCount, 0, 99_999, 0),
    failCount: intOr(f.failCount, 0, 99_999, 0),
    dirtyFiles: pathList(f.dirtyFiles),
    changedFiles: pathList(f.changedFiles),
    remote_host: strOrNull(f.remote_host, 100),
    worktree: strOrNull(f.worktree, 400),
    commonDir: strOrNull(f.commonDir, 400),
    verify,
    failing,
    planStep,
  };
}

/** Where a session can be picked up again: command templates with the session id, shown to the user and never run. */
export function resumeFor(host, session) {
  if (typeof session !== "string" || !SESSION_RE.test(session)) return [];
  if (host === "claude") return [{ host: "claude", cmd: `claude --resume ${session}` }];
  if (host === "codex") return [{ host: "codex", cmd: `codex resume ${session}` }];
  return [];
}

/** The key one worktree on one branch has: handoffs of two worktrees (or two branches) never overwrite each other. */
export function repoKeyOf({ commonDir, worktree, branch }) {
  return createHash("sha256").update(`${commonDir ?? ""}\0${worktree ?? ""}\0${branch ?? "(detached)"}`).digest("hex").slice(0, 16);
}

/** Cleaned notes (the reviewed upgrade): one line each, capped, scrubbed. null when there is nothing in them. */
export function cleanNotes(raw) {
  const n = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!n) return null;
  const list = (v, max, each) => (Array.isArray(v) ? v.map((x) => oneLineText(x, each)).filter(Boolean).slice(0, max) : []);
  const notes = {
    next_action: oneLineText(n.next_action, LIMITS.next),
    blockers: list(n.blockers, LIMITS.blockers, LIMITS.item),
    decisions: list(n.decisions, LIMITS.decisions, LIMITS.item),
    dead_ends: list(n.dead_ends, LIMITS.deadEnds, LIMITS.item),
  };
  return notes.next_action || notes.blockers.length || notes.decisions.length || notes.dead_ends.length ? notes : null;
}

export const notesHash = (notes) => createHash("sha256").update(JSON.stringify(notes ?? null)).digest("hex");

const stampOf = (ms) => Math.floor(ms).toString(36).padStart(9, "0");
/** A fresh record id: a sortable time part and a random one. */
export const newId = (now = Date.now()) => `${stampOf(now)}${randomBytes(3).toString("hex")}`;
export const recordName = (key, id) => `${key}-${id}`;
const NAME_RE = /^([0-9a-f]{16})-([0-9a-z]{15})$/;
export const parseName = (name) => {
  const m = NAME_RE.exec(name);
  return m ? { key: m[1], id: m[2] } : null;
};

/**
 * A record as it is stored (before the store adds format and MAC): facts cleaned, notes only when given. `notes` and `review` come from
 * a reviewed proposal (review.mjs) and nowhere else, so a draft passes neither.
 */
export function buildRecord({ session = null, host = "other", source = "stop", facts, now = Date.now(), endedAt = null, pinned = false, id = newId(now), notes = null, review = null }) {
  if (!SOURCES.includes(source)) refuse("unknown source");
  const f = cleanFacts(facts);
  const rec = {
    id,
    session: typeof session === "string" && SESSION_RE.test(session) ? session : null,
    host: HOSTS.includes(host) ? host : "other",
    source,
    capturedAt: now,
    endedAt: intOr(endedAt, 1, 8.64e15),
    expires: now + EXPIRE_MS,
    pinned: pinned === true,
    facts: f,
    resume: resumeFor(HOSTS.includes(host) ? host : "other", session),
    // Notes exist only with a review beside them (review.mjs makes both, behind the review token); a draft passes neither. The seal itself
    // is checked where the notes are read (review-check.mjs).
    notes: review && typeof review === "object" ? cleanNotes(notes) : null,
    review: notes && review && typeof review === "object" ? review : null,
  };
  if (holdsSecret(JSON.stringify(rec))) refuse("a secret is in the record: it is not stored");
  return rec;
}

/** Is a read record well formed enough to use? (The store already checked format 1 and the MAC.) */
export function usable(rec) {
  return !!rec && typeof rec === "object" && typeof rec.id === "string" && Number.isFinite(rec.capturedAt) && !!rec.facts && typeof rec.facts === "object";
}

/** How old a record is, in words the readers act on: "fresh" (under 12 h), "live", "hidden" (3 days: out of session start), "expired" (7 days), "gone" (30 days). Pinned: never past "live". */
export function ageState(rec, now = Date.now()) {
  if (rec?.pinned === true) return now - rec.capturedAt < FRESH_MS ? "fresh" : "live";
  const age = now - (rec?.capturedAt ?? 0);
  if (age < FRESH_MS) return "fresh";
  if (age < SOFT_HIDE_MS) return "live";
  if (age < EXPIRE_MS) return "hidden";
  if (age < DELETE_MS) return "expired";
  return "gone";
}

/** "2h", "35m", "3d": the age at a glance. */
export function ageWord(ms) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 60) return `${Math.max(1, m)}m`;
  if (m < 60 * 48) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / (60 * 24))}d`;
}

// ---- where records live ------------------------------------------------------------------------------------------------------

/**
 * The folder names this project may have in the store, best first: the registry's project id when the folder is known (so `forget` by
 * project reaches it), then a hash of the folder's real path. No database and no registry write: a hook may call it. A project the registry
 * learns of between a draft and a read changes its first name, so readers look under every one (latestAcross) and writers use the first.
 */
export async function projectKeysFor(cwd, { env = process.env } = {}) {
  const keys = [];
  try {
    // A read-only lookup: projectIdOf can write the registry (a moved folder's path), which a session start must not do.
    const { findProject, readRegistry } = await import("../../memory/projects.mjs");
    const id = findProject(readRegistry({ env }), path.resolve(cwd))?.entry?.id;
    if (id) keys.push(id);
  } catch {
    // no registry: the hash key below
  }
  let real = path.resolve(cwd);
  try {
    real = fs.realpathSync.native(real);
  } catch {
    // a folder that is gone keeps its spelling
  }
  keys.push(`d-${createHash("sha256").update(real).digest("hex").slice(0, 24)}`);
  return keys;
}

/** The first (writing) project key of a folder. */
export const projectKeyFor = async (cwd, o) => (await projectKeysFor(cwd, o))[0];

/** The record names of one key in one project folder, oldest first. */
export function namesFor(root, projectKey, key) {
  // (a large limit: the folder's file names are not trusted to be few, and the key filter runs after the listing)
  return listRecords(root, HANDOFF_STORE, projectKey, { limit: 50_000 }).filter((n) => parseName(n)?.key === key);
}

/** How far ahead of now a record's name may be stamped: a clock that is a little off is fine, a name from the far future is not a draft. */
export const SKEW_MS = 10 * 60_000;
/** The time a record's name says it was made, or null. */
export const stampOfName = (name) => {
  const p = parseName(name);
  const t = p ? parseInt(p.id.slice(0, 9), 36) : NaN;
  return Number.isFinite(t) ? t : null;
};
/** Could this name be a draft made by now? (Names are free: a planted `<key>-zzzzzzzzzzzzzzz.json` would sort as the newest forever.) */
export const plausibleName = (name, now = Date.now()) => {
  const t = stampOfName(name);
  return t !== null && t <= now + SKEW_MS;
};
/**
 * Is a file that failed to read junk? A real record is written whole (temp file and rename) and verifies, so on a write anything of this key that does not
 * is junk (a planted name, a copy under another name, a forged seal), EXCEPT a file that parses as a record of a newer format: a newer version in a
 * shared root wrote it, and this version leaves it alone.
 */
function isJunk(root, projectKey, name, reason) {
  if (reason === "unreadable" || reason === "link" || reason === "not-a-file" || reason === "hard-link" || reason === "oversize" || reason === "absent") return false;
  if (reason !== "bad-format") return true; // bad-seal, bad-name
  const t = readTextInside(root, ["memory", HANDOFF_STORE, projectKey], `${name}.json`, { maxBytes: RECORD_STORES.handoffs.maxBytes });
  if (!t.ok) return false;
  try {
    const j = JSON.parse(t.text);
    return !(j && typeof j === "object" && !Array.isArray(j) && Number.isFinite(j.format) && j.format > 1);
  } catch {
    return true; // not JSON at all
  }
}

/** Remove one record file (a plain file inside the store, never through a link). → true when it is gone. */
export function removeRecord(root, projectKey, name) {
  try {
    const dir = walkInside(root, ["memory", HANDOFF_STORE, projectKey]);
    if (!dir || !parseName(name)) return false;
    const file = path.join(dir, `${name}.json`);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) return false;
    fs.unlinkSync(file);
    return true;
  } catch (e) {
    return e?.code === "ENOENT";
  }
}

/** Read one record by name. → { ok: true, rec, name } | { ok: false, reason, name } (reason: the store's, "bad-seal" among them). */
export function readNamed(root, projectKey, name) {
  const r = readRecordChecked(root, HANDOFF_STORE, projectKey, name);
  if (!r.ok) return { ok: false, reason: r.reason, name };
  if (!usable(r.record)) return { ok: false, reason: "bad-format", name };
  // The name is part of the record's place: the id in the name is the record's own, so a copy under another name is no record.
  if (r.record.id !== parseName(name)?.id) return { ok: false, reason: "bad-name", name };
  return { ok: true, rec: r.record, name };
}

/** Why a record was not shown, as one plain sentence. */
export const refusalText = (reason) =>
  reason === "bad-name" ? "the record's name does not match its id, so it is not shown"
    : reason === "bad-seal" ? "integrity check failed: the record was not made by this install (or was changed), so it is not shown"
    : reason === "bad-format" ? "the record is not in a format this version reads, so it is not shown"
    : `the record could not be read (${reason}), so it is not shown`;

/**
 * Cleanup, on a write (a read never changes the store): past 30 days goes (pinned stays), only the newest MAX_PER_KEY unpinned records of a
 * key stay, and every file of the key that does not verify goes at once (isJunk: junk shapes only; a newer version's records stay). Never throws.
 * → the number removed.
 */
export function sweep(root, projectKey, key, { now = Date.now(), keep = MAX_PER_KEY } = {}) {
  let removed = 0;
  try {
    const names = namesFor(root, projectKey, key); // oldest first
    const unpinned = [];
    for (const name of names) {
      const r = readNamed(root, projectKey, name);
      if (!r.ok) {
        if (isJunk(root, projectKey, name, r.reason) && removeRecord(root, projectKey, name)) removed++;
        continue;
      }
      if (!plausibleName(name, now)) continue; // a verified record with a future-stamped name is never "latest" and never counts toward the cap
      if (r.rec.pinned === true) continue;
      if (now - r.rec.capturedAt >= DELETE_MS) {
        if (removeRecord(root, projectKey, name)) removed++;
        continue;
      }
      unpinned.push(name);
    }
    for (const name of unpinned.slice(0, Math.max(0, unpinned.length - keep))) if (removeRecord(root, projectKey, name)) removed++;
  } catch {
    // cleanup never breaks a read or a write
  }
  return removed;
}

/**
 * Write a draft (or any record) for one key. The new record is written whole before an older one is touched, so a kill keeps the
 * previous draft. → { name, rec }
 */
export function saveRecord(root, projectKey, key, rec, { now = Date.now() } = {}) {
  if (!/^[0-9a-f]{16}$/.test(key)) refuse("bad key");
  const name = recordName(key, rec.id);
  try {
    writeRecord(root, HANDOFF_STORE, projectKey, name, rec);
  } catch (e) {
    if (e instanceof StoreRefusal) refuse(`not stored (${e.reason})`);
    throw e;
  }
  sweep(root, projectKey, key, { now });
  return { name, rec };
}

/** How long a read may look through a folder of junk names before it gives up (the count bound is 2000 files). A test passes its own `budgetMs`. */
export const LATEST_BUDGET_MS = 150;
/**
 * The latest record of a key: the newest one that verifies (its seal, its place and its name's id), with a name stamped no later than now. A file
 * that does not verify never hides a good one, so a planted name cannot shadow the real handoff. → { ok: true, rec, name } | { ok: false,
 * reason: "absent" } | { ok: false, reason, name, text } when records are there and none verifies (the newest one's refusal, with the sentence to
 * show). A read only: it never changes the store (sweep runs on a write).
 */
export function latestFor(root, projectKey, key, { now = Date.now(), budgetMs = LATEST_BUDGET_MS } = {}) {
  const names = namesFor(root, projectKey, key).filter((n) => plausibleName(n, now));
  let refusal = null;
  const started = Date.now();
  for (let i = names.length - 1; i >= 0; i--) {
    const r = readNamed(root, projectKey, names[i]);
    if (r.ok) return r;
    refusal ??= { ...r, text: refusalText(r.reason) };
    if (names.length - i >= 2000 || Date.now() - started > budgetMs) break; // bounded: a folder of junk cannot make a read slow (the next draft write clears it)
  }
  return refusal ?? { ok: false, reason: "absent" };
}

/** latestFor across several project keys (see projectKeysFor): the newest record wins; with none, the first refusal, else "absent". Adds `projectKey`. */
export function latestAcross(root, projectKeys, key, { now = Date.now() } = {}) {
  let best = null;
  let refusal = null;
  for (const projectKey of projectKeys) {
    const r = latestFor(root, projectKey, key, { now });
    if (r.ok) {
      if (!best || r.rec.capturedAt > best.rec.capturedAt) best = { ...r, projectKey };
    } else if (r.reason !== "absent") refusal ??= { ...r, projectKey };
  }
  return best ?? refusal ?? { ok: false, reason: "absent" };
}

/** Every record of a key, newest first, with the ones that fail a check marked. */
export function listKey(root, projectKey, key) {
  return namesFor(root, projectKey, key)
    .reverse()
    .map((name) => readNamed(root, projectKey, name));
}

/**
 * The other worktrees and branches of this repository that have a handoff: [{ branch, worktree, ageMs, name }], by name only (never loaded).
 * Looks in this project's folder and in the other project folders of the store, matching on the recorded common git dir. A bounded scan.
 */
export function siblingsOf(root, { projectKey, key, commonDir, now = Date.now(), maxFolders = 30 }) {
  const out = [];
  try {
    const base = walkInside(root, ["memory", HANDOFF_STORE]);
    if (!base) return out;
    const others = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== projectKey).map((d) => d.name);
    const keys = [projectKey, ...others].slice(0, maxFolders);
    for (const pk of keys) {
      const newestPerKey = new Map();
      for (const name of listRecords(root, HANDOFF_STORE, pk)) {
        const p = parseName(name);
        if (p && p.key !== key) newestPerKey.set(p.key, name);
      }
      for (const name of newestPerKey.values()) {
        const r = readNamed(root, pk, name);
        if (!r.ok || !commonDir || r.rec.facts.commonDirHash !== hashOf(commonDir)) continue;
        if (ageState(r.rec, now) === "gone" || ageState(r.rec, now) === "expired") continue;
        out.push({ branch: r.rec.facts.branch, worktree: r.rec.facts.worktree ? path.basename(r.rec.facts.worktree) : null, ageMs: now - r.rec.capturedAt, name });
      }
    }
  } catch {
    // a store that cannot be listed has no siblings to show
  }
  return out.sort((a, b) => a.ageMs - b.ageMs).slice(0, 8);
}

export const RECORD_STORE_SPEC = RECORD_STORES.handoffs;
