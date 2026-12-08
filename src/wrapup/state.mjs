// Session state of the wrap-up loop (13 §3, §5.3): one small JSON file per session in the
// project's wrapup/sessions/, the SessionEnd markers in wrapup/pending/, and a small
// ledger of passes (daily count, passes nobody accepted). Reading and writing a session's
// file is the only work the Stop step does when the session is no end.
//
// status: null (nothing yet) | "typed" (the user ran /wrap-up) | "blocked" (the Stop block
// was sent) | "done" | "skipped" | "offered". A status other than null means a pass was
// decided for this session: it is never decided twice.

import fs from "node:fs";
import path from "node:path";
import { listJson, readJson, sessionKey, sub, writeJson, DAY_MS } from "./util.mjs";

const sessionFile = (cwd, sid) => path.join(sub(cwd, "sessions"), `${sessionKey(sid)}.json`);
const pendingFile = (cwd, sid) => path.join(sub(cwd, "pending"), `${sessionKey(sid)}.json`);
const ledgerFile = (cwd) => path.join(sub(cwd, "ledger"), "passes.json");

// Strictly increasing within this process, so two sessions touched in the same millisecond still order.
let lastStamp = 0;
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));

export function readSession(cwd, sid) {
  if (!sid) return null;
  const s = readJson(sessionFile(cwd, sid));
  return s && typeof s === "object" ? s : null;
}

/** Read-modify-write: `fn(old|{}) → new`. Never throws; → the new state. */
export function updateSession(cwd, sid, fn) {
  if (!sid) return null;
  const old = readSession(cwd, sid) ?? {};
  const next = fn({ ...old }) ?? old;
  next.session = String(sid);
  next.updated = stamp();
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
  try {
    fs.rmSync(pendingFile(cwd, sid), { force: true });
  } catch {
    // gone already
  }
}
/** Markers not yet offered or run, newest first, apart from `except` (the session now starting). */
export const listPending = (cwd, { except = null } = {}) =>
  listJson(sub(cwd, "pending"))
    .map((f) => readJson(f))
    .filter((m) => m && m.session && m.session !== except)
    .sort((a, b) => (b.ended_at ?? 0) - (a.ended_at ?? 0));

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

export const autoPassesToday = (cwd, now = Date.now()) => readLedger(cwd).passes.filter((p) => p.kind === "auto" && now - p.at < DAY_MS).length;

/** The last three passes each proposed something and nothing was accepted: the user isn't using it. */
export function lastThreeIgnored(cwd) {
  const last = readLedger(cwd).passes.filter((p) => p.proposed > 0).slice(-3);
  return last.length === 3 && last.every((p) => !p.accepted);
}
