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

// The format of every JSON file the engine keeps under <adRoot>/verify (run state, last-run,
// evidence, guard state, the session bind), written as `format`. A plugin update can leave
// files from another version: a file with no `format` is the first one (this one's shape);
// a newer or malformed one is ignored, never read and never a crash (verification plan P8).
export const STATE_FORMAT = 1;

/** The parsed value when this version can read it (a plain object, format absent or 1..STATE_FORMAT), else null. */
export function readableState(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  if (v.format === undefined) return v;
  return Number.isInteger(v.format) && v.format >= 1 && v.format <= STATE_FORMAT ? v : null;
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
  const value = { sessionId: String(sessionId), cwd: canon(cwd), at: now, ...data, format: STATE_FORMAT };
  writePrivate(runStatePath(cwd, sessionId, opts), JSON.stringify(value, null, 2) + "\n");
  return value;
}

/** The session's run state for cwd, or null when missing, unreadable or older than the TTL (a stale file is removed). */
export function getRunState(cwd, sessionId, { now = Date.now(), ttlMs = RUN_TTL_MS, ...opts } = {}) {
  const file = runStatePath(cwd, sessionId, opts);
  let v;
  try {
    v = readableState(JSON.parse(fs.readFileSync(file, "utf8")));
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

// The session a `verify run` belongs to, when its command line can't carry it: the setup
// route's tool.before hook sees the command start and binds the hook's session id here;
// the engine takes it if it is fresh (2 min) and removes it.
export const BIND_TTL_MS = 2 * 60 * 1000;
const bindPath = (cwd, opts) => path.join(verifyDir(cwd, opts), "bound-session.json");

export function bindSession(cwd, sessionId, { now = Date.now(), ...opts } = {}) {
  if (!sessionId) return null;
  writePrivate(bindPath(cwd, opts), JSON.stringify({ format: STATE_FORMAT, sessionId: String(sessionId).slice(0, 200), cwd: canon(cwd), at: now }) + "\n");
  return String(sessionId);
}

export function takeBoundSession(cwd, { now = Date.now(), ...opts } = {}) {
  const f = bindPath(cwd, opts);
  let v = null;
  try {
    v = readableState(JSON.parse(fs.readFileSync(f, "utf8")));
  } catch {
    return null;
  }
  try {
    fs.rmSync(f, { force: true });
  } catch {}
  if (v?.cwd !== canon(cwd) || typeof v.at !== "number" || now - v.at > BIND_TTL_MS || now < v.at - 60_000 || !v.sessionId) return null;
  return String(v.sessionId);
}
