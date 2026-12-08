// The verify engine's one state path: <adRoot>/verify/<project-slug>/. Only the
// engine (node) writes here; agents read the summary. Files are 0600, folders 0700.
//
//   verifyDir(cwd)                       the project's folder
//   writeSummary / readSummary           last-summary.md
//   setRunState / getRunState / clearRunState   run state keyed by session id + cwd, 2 h TTL

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";

export const RUN_TTL_MS = 2 * 60 * 60 * 1000;
export const SUMMARY_FILE = "last-summary.md";

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const canon = (cwd) => {
  const r = path.resolve(cwd);
  return process.platform === "win32" ? r.toLowerCase() : r;
};

/** A readable, collision-safe folder name for a project: "<basename>-<hash10>". */
export function projectSlug(cwd) {
  const base = path.basename(path.resolve(cwd)).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 40) || "root";
  return `${base}-${sha(canon(cwd)).slice(0, 10)}`;
}

export function verifyDir(cwd, { env = process.env } = {}) {
  return path.join(adRoot({ env }), "verify", projectSlug(cwd));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

/** Write a private file atomically (0600). */
export function writePrivate(file, text) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  try {
    fs.chmodSync(tmp, 0o600);
  } catch {}
  fs.renameSync(tmp, file);
  return file;
}

export function summaryPath(cwd, opts) {
  return path.join(verifyDir(cwd, opts), SUMMARY_FILE);
}

export function writeSummary(cwd, text, opts) {
  return writePrivate(summaryPath(cwd, opts), text);
}

/** This session's own copy of its last summary (two sessions in one project don't overwrite each other). */
export function sessionSummaryPath(cwd, sessionId, opts) {
  return path.join(verifyDir(cwd, opts), "summaries", `${sha(`${String(sessionId)}\0${canon(cwd)}`).slice(0, 24)}.md`);
}

export function readSummary(cwd, opts) {
  try {
    return fs.readFileSync(summaryPath(cwd, opts), "utf8");
  } catch {
    return null;
  }
}

export function runStatePath(cwd, sessionId, opts) {
  return path.join(verifyDir(cwd, opts), "runs", `${sha(`${String(sessionId)}\0${canon(cwd)}`).slice(0, 24)}.json`);
}

export function setRunState(cwd, sessionId, data, { now = Date.now(), ...opts } = {}) {
  const value = { sessionId: String(sessionId), cwd: canon(cwd), at: now, ...data };
  writePrivate(runStatePath(cwd, sessionId, opts), JSON.stringify(value, null, 2) + "\n");
  return value;
}

/** The session's run state for cwd, or null when missing, unreadable or older than the TTL (a stale file is removed). */
export function getRunState(cwd, sessionId, { now = Date.now(), ttlMs = RUN_TTL_MS, ...opts } = {}) {
  const file = runStatePath(cwd, sessionId, opts);
  let v;
  try {
    v = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (v?.sessionId !== String(sessionId) || v?.cwd !== canon(cwd)) return null;
  if (!(typeof v.at === "number") || now - v.at > ttlMs || now < v.at - 60_000) {
    try {
      fs.rmSync(file, { force: true });
    } catch {}
    return null;
  }
  return v;
}

export function clearRunState(cwd, sessionId, opts = {}) {
  fs.rmSync(runStatePath(cwd, sessionId, opts), { force: true });
}
