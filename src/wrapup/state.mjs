// Session state of the wrap-up loop (13 §3, §5.3): one small JSON file per session in the
// project's wrapup/sessions/, the SessionEnd markers in wrapup/pending/, and a small
// ledger of passes (daily count, passes nobody accepted). Reading and writing a session's
// file is the only work the Stop step does when the session is no end.
//
// status: null (nothing yet) | "typed" (the user ran /wrap-up) | "blocked" (the Stop block
// was sent) | "done" (it ended without a pass and a later session made it) | "skipped" |
// "offered". A status other than null means a pass was decided for this session: it is
// never decided twice.

import fs from "node:fs";
import path from "node:path";
import { DAY_MS, listJson, readJson, sessionKey, sub, writeJson } from "./util.mjs";

const sessionFile = (cwd, sid) => path.join(sub(cwd, "sessions"), `${sessionKey(sid)}.json`);
const pendingFile = (cwd, sid) => path.join(sub(cwd, "pending"), `${sessionKey(sid)}.json`);
const offeredFile = (cwd, sid) => path.join(sub(cwd, "pending"), `${sessionKey(sid)}.offered`);
const ledgerFile = (cwd) => path.join(sub(cwd, "ledger"), "passes.json");

// Strictly increasing within this process, so two sessions touched in the same millisecond still order.
let lastStamp = 0;
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));

export function readSession(cwd, sid) {
  if (!sid) return null;
  const s = readJson(sessionFile(cwd, sid));
  return s && typeof s === "object" ? s : null;
}

/**
 * Read-modify-write: `fn(old|{}) → new`. Never throws; → the new state. `touch: false`: work on a session that has ended, done from
 * another one, so it must not look like the session in use now.
 */
export function updateSession(cwd, sid, fn, { touch = true } = {}) {
  if (!sid) return null;
  const old = readSession(cwd, sid) ?? {};
  const next = fn({ ...old }) ?? old;
  next.session = String(sid);
  if (touch || !next.updated) next.updated = stamp();
  writeJson(sessionFile(cwd, sid), next);
  return next;
}

/** Sessions of this project, newest first (by their last update). */
export function listSessions(cwd) {
  return listJson(sub(cwd, "sessions"))
    .map((f) => readJson(f))
    .filter((s) => s && s.session)
    .sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
}

/** The newest session of the project: what a tool that doesn't know the session id works on. */
export const currentSession = (cwd) => listSessions(cwd)[0] ?? null;

// SessionEnd markers ----------------------------------------------------------

export const writePending = (cwd, sid, marker) => writeJson(pendingFile(cwd, sid), { ...marker, session: String(sid) });
export const readPending = (cwd, sid) => readJson(pendingFile(cwd, sid));
export function clearPending(cwd, sid) {
  for (const f of [pendingFile(cwd, sid), offeredFile(cwd, sid)]) {
    try {
      fs.rmSync(f, { force: true });
    } catch {
      // gone already
    }
  }
}
/**
 * May this caller say that the session is waiting? True once for each session, ever: the file is made exclusively, so two sessions that
 * start together never both say it. When it can't be written nothing is said.
 */
export function claimOffer(cwd, sid) {
  try {
    fs.writeFileSync(offeredFile(cwd, sid), "", { flag: "wx", mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}
/** The SessionEnd markers, newest first, apart from `except` (a session id). */
export const listPending = (cwd, { except = null } = {}) =>
  listJson(sub(cwd, "pending"))
    .map((f) => readJson(f))
    .filter((m) => m && m.session && m.session !== except)
    .sort((a, b) => (b.ended_at ?? 0) - (a.ended_at ?? 0));

/**
 * The sessions that ended without a wrap-up and still wait for one, newest first, never `except` (the session that asks). One that was
 * resumed and prompted again since goes on: its next end writes its marker anew.
 */
export const listWaiting = (cwd, { except = null } = {}) =>
  listPending(cwd, { except }).filter((m) => {
    const s = readSession(cwd, m.session);
    return !["done", "skipped"].includes(s?.status ?? "") && (s?.prompts ?? 0) <= (m.prompts ?? 0);
  });

/** After this long a session's counters and its marker go: a session start reads them, so they must not pile up, and the host has cleared the transcript by then. */
export const KEEP_DAYS = 30;
export function tidySessions(cwd, { now = Date.now() } = {}) {
  for (const dir of [sub(cwd, "sessions"), sub(cwd, "pending")]) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue; // nothing recorded here
    }
    for (const n of names) {
      try {
        if (now - fs.statSync(path.join(dir, n)).mtimeMs > KEEP_DAYS * DAY_MS) fs.rmSync(path.join(dir, n), { force: true });
      } catch {
        // gone already
      }
    }
  }
}

// Passes ledger ----------------------------------------------------------------

/** { passes: [{ session, at, proposed, accepted, kind: "auto"|"typed" }] }, newest last, 60 kept. */
export function readLedger(cwd) {
  const l = readJson(ledgerFile(cwd));
  return { passes: Array.isArray(l?.passes) ? l.passes : [] };
}

export function recordPass(cwd, { session, proposed = 0, kind = "auto", at = Date.now() }) {
  const l = readLedger(cwd);
  const row = l.passes.find((p) => p.session === session);
  if (row) row.proposed = (row.proposed ?? 0) + proposed;
  else l.passes.push({ session, at, proposed, accepted: 0, kind });
  writeJson(ledgerFile(cwd), { passes: l.passes.slice(-60) });
}

export function recordAccepted(cwd, session, n = 1) {
  const l = readLedger(cwd);
  const row = l.passes.find((p) => p.session === session);
  if (!row) return;
  row.accepted = (row.accepted ?? 0) + n;
  writeJson(ledgerFile(cwd), l);
}
