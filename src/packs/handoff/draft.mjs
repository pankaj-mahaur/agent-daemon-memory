// The draft writer (packs-2 plan 4.2, decision D1): facts, plus the notes this session already wrote (notes.mjs); never a prompt for the user. Called by the Stop row (an `after`
// step: it runs even when an earlier row blocked and it cannot block), the PreCompact row, `wrapup_brief`, and the typed / CLI `handoff save`.
// SessionEnd only stamps `endedAt` (no git there).
//
// A draft is written when the tree fingerprint (or the verify result) changed since the last draft of this worktree and branch, or there is
// none. The record is written whole to a temp file and renamed, so a kill leaves the previous draft. Never throws.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../../ad-root.mjs";
import { captureFacts } from "./capture.mjs";
import { sweepGoneBranches } from "./expiry.mjs";
import { FRESH_MS, buildRecord, latestAcross, namesFor, parseName, projectKeysFor, readNamed, repoKeyOf, saveRecord, HANDOFF_STORE } from "./record.mjs";
import { listRecords, writeRecord } from "../store.mjs";

const hostOf = (h) => (h === "claude" || h === "codex" ? h : "other");
const sessionHash = (s) => createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 24);

/** Where the Stop step leaves "this session's draft is <project>/<name>", for the SessionEnd stamp (files only). */
const pointerPath = (root, session) => path.join(root, "state", "packs", "handoff-last", `${sessionHash(session)}.json`);

const same = (prev, f) =>
  !!prev && prev.head === f.head && prev.dirtyHash === f.dirtyHash && (prev.verify?.verdict ?? null) === (f.verify?.verdict ?? null) && (prev.verify?.at ?? null) === (f.verify?.at ?? null) && (prev.failCount ?? 0) === (f.failCount ?? 0);

/**
 * The notes of the previous draft that this new one keeps: those the same session wrote (or one of the two is not known), for 12 hours. Another
 * session's notes do not follow into a draft of newer work: they said where that session stopped.
 */
function carriedNotes(rec, session, now) {
  const at = Number.isFinite(rec.notesAt) ? rec.notesAt : rec.capturedAt;
  if (!rec.notes || now - at >= FRESH_MS || (rec.notesSession && session && rec.notesSession !== session)) return {};
  return { notes: rec.notes, notesAt: at, notesSession: rec.notesSession ?? null };
}

/**
 * @param {{ cwd: string, session?: string|null, host?: string|null, source: "stop"|"precompact"|"brief"|"typed", env?: object, now?: number,
 *           deadline?: number, root?: string, projectKey?: string, force?: boolean, auto?: boolean }} o
 *   auto: an automatic draft (Stop, PreCompact, brief): honours handoff.draft=off. A typed or CLI save is the user's own request: it only needs packs.enabled.
 * @returns {Promise<{ ok: true, name: string, rec: object, skipped?: boolean } | { ok: false, why: string }>}
 */
export async function writeDraft(o) {
  try {
    const env = o.env ?? process.env;
    const now = o.now ?? Date.now();
    const { packSetting } = await import("../settings.mjs");
    if (packSetting("packs.enabled", { env }) === "off") return { ok: false, why: "the packs are switched off (packs.enabled=off)" };
    if (o.auto !== false && o.source !== "typed" && packSetting("handoff.draft", { env }) === "off") return { ok: false, why: "handoff.draft is off" };
    const got = await captureFacts({ cwd: o.cwd, session: o.session ?? null, env, deadline: o.deadline, changed: o.source !== "stop" });
    if (!got) return { ok: false, why: "not in a git repository, or git had no time left" };
    const root = o.root ?? adRoot({ env });
    const keys = o.projectKey ? [o.projectKey] : await projectKeysFor(o.cwd, { env });
    const projectKey = keys[0];
    const key = repoKeyOf({ commonDir: got.dirs.commonDir, worktree: got.dirs.worktree, branch: got.facts.branch });
    const prev = latestAcross(root, keys, key, { now });
    if (!o.force && prev.ok && same(prev.rec.facts, got.facts)) {
      leavePointer(root, o.session, prev.projectKey, key, prev.name);
      return { ok: true, skipped: true, name: prev.name, rec: prev.rec };
    }
    // A pin follows "latest": the new draft takes it and the older record lets go, so a pin never gets stuck on a record nothing shows any more.
    const carry = prev.ok && prev.rec.pinned === true;
    const rec = buildRecord({ session: o.session ?? null, host: hostOf(o.host), source: o.source, facts: got.facts, now, pinned: carry, ...(prev.ok ? carriedNotes(prev.rec, o.session ?? null, now) : {}) });
    const { name } = saveRecord(root, projectKey, key, rec, { now });
    if (carry) rewritePin(root, prev.projectKey, prev.name, false);
    leavePointer(root, o.session, projectKey, key, name);
    // Cleanup of records whose branch is gone lives here, not at session start: only with time to spare (the draft is already written), and a
    // git call that has no time left answers "cannot say", which keeps the record.
    const spare = (Number.isFinite(o.deadline) ? o.deadline : Date.now() + 3000) - Date.now();
    if (spare > 800) sweepGoneBranches(root, projectKey, o.cwd, { ownKey: key, deadline: Date.now() + Math.min(spare - 300, 1500), env });
    return { ok: true, name, rec, key, projectKey };
  } catch (e) {
    const why = String(e?.reason ?? e?.message ?? e).slice(0, 160);
    if (/a secret is in the record/.test(why)) noteDropped(o.root ?? adRoot({ env: o.env ?? process.env }), o.now ?? Date.now());
    return { ok: false, why };
  }
}

const droppedPath = (root) => path.join(root, "state", "packs", "handoff-dropped.json");

/** A draft was not stored because a secret survived the scrubber: count it, so `packs status` can say so (the draft itself is never kept). */
export function noteDropped(root, now) {
  try {
    const prev = droppedDrafts(root);
    fs.mkdirSync(path.dirname(droppedPath(root)), { recursive: true, mode: 0o700 });
    fs.writeFileSync(droppedPath(root), JSON.stringify({ count: prev.count + 1, last: now }) + "\n", { mode: 0o600 });
  } catch {
    // a counter that cannot be written is not worth more than the dropped draft
  }
}

/** → { count, last } of the drafts dropped for a secret (0 when none). */
export function droppedDrafts(root) {
  try {
    const j = JSON.parse(fs.readFileSync(droppedPath(root), "utf8"));
    return { count: Number.isInteger(j.count) && j.count > 0 ? j.count : 0, last: Number.isFinite(j.last) ? j.last : null };
  } catch {
    return { count: 0, last: null };
  }
}

function leavePointer(root, session, projectKey, key, name) {
  if (!session) return;
  try {
    const file = pointerPath(root, session);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ projectKey, key, name }) + "\n", { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // the SessionEnd stamp is a nicety: a missing pointer means no endedAt
  }
}

/**
 * Rewrite one record with another `pinned`. A read-modify-write with no lock: a draft written between the read and the write can lose this
 * change (or this change can overwrite the draft's rewrite of the same record). Both are harmless: a pin is a convenience and the next draft
 * carries it again.
 */
function rewritePin(root, projectKey, name, pinned) {
  const r = readNamed(root, projectKey, name);
  if (!r.ok || (r.rec.pinned === true) === pinned) return false;
  const next = { ...r.rec, pinned };
  delete next.mac;
  writeRecord(root, HANDOFF_STORE, projectKey, name, next);
  return true;
}

/** SessionEnd: stamp `endedAt` on this session's draft. Files only, no git; skipped when there is no pointer or the record does not verify. */
export function stampEnded({ session, env = process.env, now = Date.now(), root: givenRoot }) {
  try {
    if (!session) return false;
    const root = givenRoot ?? adRoot({ env });
    const p = JSON.parse(fs.readFileSync(pointerPath(root, session), "utf8"));
    const r = readNamed(root, p.projectKey, p.name);
    if (!r.ok || r.rec.endedAt) return false;
    // (a read-modify-write with no lock, like rewritePin: a draft or a pin written in between can lose this stamp, which is harmless)
    const next = { ...r.rec, endedAt: now };
    delete next.mac;
    writeRecord(root, HANDOFF_STORE, p.projectKey, p.name, next);
    fs.rmSync(pointerPath(root, session), { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * The pins that can still be shown: the newest record of each key in these project folders, when it is pinned (an older pinned record of a key
 * is not shown any more, so it does not count). `except`: a key not counted (the one being pinned).
 */
function shownPins(root, projectKeys, except) {
  let n = 0;
  for (const pk of projectKeys) {
    const newest = new Map();
    for (const name of listRecords(root, HANDOFF_STORE, pk)) {
      const p = parseName(name);
      if (p) newest.set(p.key, name); // names sort by time: the last one of a key is its newest
    }
    for (const [k, name] of newest) {
      if (k === except) continue;
      const r = readNamed(root, pk, name);
      if (r.ok && r.rec.pinned === true) n++;
    }
  }
  return n;
}

/**
 * Pin or unpin this worktree and branch's handoff. A pin is on the latest record and moves with it (writeDraft carries it to the next draft);
 * `unpin` clears every pin of this key, and says so when there was none. At most `maxPinned` can be shown pinned at once.
 * A read-modify-write with no lock (see rewritePin): harmless.
 * → { ok, why? }
 */
export async function setPinned({ cwd, pinned, env = process.env, now = Date.now(), root: givenRoot, projectKey: givenKey, maxPinned = 3 }) {
  try {
    const { identityOf } = await import("./identity.mjs");
    const id = identityOf(cwd, { env, remainingMs: 2000 });
    if (!id) return { ok: false, why: "not in a git repository" };
    const root = givenRoot ?? adRoot({ env });
    const keys = givenKey ? [givenKey] : await projectKeysFor(cwd, { env });
    if (!pinned) {
      let cleared = 0;
      for (const pk of keys) for (const name of namesFor(root, pk, id.key)) if (rewritePin(root, pk, name, false)) cleared++;
      return cleared ? { ok: true, cleared } : { ok: false, why: "nothing was pinned" };
    }
    const latest = latestAcross(root, keys, id.key, { now });
    if (!latest.ok) return { ok: false, why: latest.reason === "absent" ? "no handoff is recorded for this worktree and branch" : latest.text };
    if (latest.rec.pinned !== true && shownPins(root, keys, id.key) >= maxPinned) return { ok: false, why: `at most ${maxPinned} handoffs can be pinned: unpin one first` };
    rewritePin(root, latest.projectKey, latest.name, true);
    return { ok: true, name: latest.name };
  } catch (e) {
    return { ok: false, why: String(e?.message ?? e).slice(0, 160) };
  }
}
