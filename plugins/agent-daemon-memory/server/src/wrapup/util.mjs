// Shared plumbing of the session-end learning loop (src/wrapup/): where its files live,
// small JSON helpers, id and path hygiene. No imports beyond node built-ins and this
// package's own path helpers: the hook dispatcher loads it.
//
// Everything the loop stores sits in the project's data folder (memory/project-dir.mjs),
// under wrapup/: sessions/ (one small state file per session), pending/ (SessionEnd
// markers), briefs/ (what each brief showed), proposals/ (one JSON per proposal, with its
// status), undo/ (reverse operations of applied proposals), rejected.json (keyed hashes).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { outsideDir } from "../memory/project-dir.mjs";
import { adRoot } from "../ad-root.mjs";

export const DAY_MS = 86_400_000;
/** Pending proposals expire after this long; an expired one can be restored for RESTORE_DAYS. */
export const EXPIRY_DAYS = 14;
export const RESTORE_DAYS = 7;
/** At most this many proposals per session (the validator drops the rest) and pending in all. */
export const MAX_PER_SESSION = 8;
/** Of those, at most this many may be non-learning proposals (a skill, a doc, a handoff, a pack's kind: D6, the review load). Learnings do not count. */
export const MAX_NONLEARNING_PER_SESSION = 3;
export const MAX_PENDING = 30;
/** Flagged proposals wait apart from the 30: junk that screens as flagged can't fill the queue and block real wrap-ups, and it is capped itself. */
export const MAX_FLAGGED = 20;
export const MAX_BODY = 6 * 1024;
export const MAX_DIFF_LINES = 200;

/**
 * Where the loop keeps its files for a project: under the ad root's protected memory/ folder
 * (<root>/memory/wrapup/<project folder>), never inside the repository. A repository that is
 * the user's own (`ad init` made .agent-daemon/ in it) therefore holds none of the briefs,
 * sessions, proposals or undo records, git can't push them, and an agent's write tools and shell
 * can't forge them (hooks/self-protect.mjs protects <root>/memory).
 */
const dirs = new Map();
export function wrapupDir(cwd) {
  const root = adRoot();
  const key = `${root}\0${path.resolve(cwd)}`;
  let d = dirs.get(key);
  if (!d) {
    d = path.join(root, "memory", "wrapup", path.basename(outsideDir(cwd)));
    dirs.set(key, d);
  }
  return d;
}
export const sub = (cwd, name) => path.join(wrapupDir(cwd), name);

/** A session id as a file name: itself when plain, else its hash. */
export const sessionKey = (sid) => {
  const s = String(sid ?? "");
  return /^[A-Za-z0-9._-]{1,96}$/.test(s) && !/^\.+$/.test(s) ? s : createHash("sha256").update(s).digest("hex").slice(0, 32);
};

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");
export const newId = () => `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** Write a file in one rename; creates the folder. Never throws. → true when written. */
export function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

export function listJson(dir) {
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".json"))
      .map((n) => path.join(dir, n));
  } catch {
    return [];
  }
}

/** Home folder spelled `~`, in text that leaves the machine's own folders (briefs, proposals). */
export function homeToTilde(text, home = os.homedir()) {
  let out = String(text ?? "");
  const variants = new Set([home, home.replace(/\\/g, "/")].filter((h) => h && h.length > 2));
  for (const h of variants) out = out.split(h).join("~");
  return out;
}

/**
 * The real path of a file or folder: the real path of its nearest existing ancestor plus what
 * doesn't exist yet. Two paths compared through this agree on where they really are, symlinks
 * and a temp folder's own aliases (macOS /var) included, even before either exists.
 */
export function realOrResolved(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(cur), ...rest.reverse());
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return path.resolve(p);
      rest.push(path.basename(cur));
      cur = up;
    }
  }
}

/** Is `child` inside `root` (both real paths; the root itself doesn't count)? */
export function inside(root, child) {
  const r = path.relative(root, child);
  return Boolean(r) && !r.startsWith("..") && !path.isAbsolute(r);
}

export const normText = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * A file's text, only when it is valid UTF-8 that writes back byte for byte (what we read, decoded and encoded again, is the
 * file). Anything else (a Latin-1 file, a lone surrogate, a binary) is not text to edit: null. → { text, raw } | { missing:true } | { lossy:true }
 */
export function readExact(file) {
  let raw;
  try {
    raw = fs.readFileSync(file);
  } catch {
    return { missing: true };
  }
  const text = raw.toString("utf8");
  return Buffer.from(text, "utf8").equals(raw) ? { text, raw } : { lossy: true };
}
/** The hash of a file's raw bytes (the same as the hash of its text when it round-trips). */
export const sha256Bytes = (buf) => createHash("sha256").update(buf).digest("hex");
