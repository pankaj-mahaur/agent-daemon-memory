// The packs' own record writer (handoff, plan, project map, skill evals). Records live outside the repo:
//   <ad root>/memory/<store>/<projectKey>/<name>.json
// It is not a wrapper of memory/memory-file.mjs (that writer serves memory files under fixed roots) and not of wrapup/apply.mjs
// (repo docs and skills): it has its own checks, because these records are read back as data an agent will see.
//
//   write   per-segment lstat walk (a link anywhere refuses), a temp file in the target folder opened O_CREAT|O_EXCL|O_NOFOLLOW at
//           0600, fsync, rename; the real path stays inside the root and the target is a plain file with one link, before and after
//   read    O_NOFOLLOW, a plain file with one link, size under the store's cap, JSON with format 1, and an agent-seal MAC bound to
//           the record's place; anything else reads as absent (with the reason, for doctor)
//
// What is stored is a record of what the engine wrote. The MAC says "recorded", never "approved" (security/agent-seal.mjs).
// The store names and their seal purposes are fixed here: a caller cannot pick either. Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { AGENT_SEAL_PURPOSE, normaliseRecord, sealAgent, verifyAgent } from "../security/agent-seal.mjs";

export const RECORD_FORMAT = 1;
const KB = 1024;

/**
 * The record stores: folder name under <root>/memory, the seal purpose of what is written there, the size cap of one record.
 * Frozen. `log` stores are append-only files a hook writes itself (no MAC per line); they are listed so purge, forget, export and
 * uninstall know them (packs/stores.mjs), but this writer does not write them.
 */
export const RECORD_STORES = Object.freeze({
  plans: Object.freeze({ purpose: AGENT_SEAL_PURPOSE.planRecord, maxBytes: 64 * KB }),
  handoffs: Object.freeze({ purpose: AGENT_SEAL_PURPOSE.handoffRecord, maxBytes: 32 * KB }),
  map: Object.freeze({ purpose: AGENT_SEAL_PURPOSE.mapIndex, maxBytes: 256 * KB }),
  "skill-evals": Object.freeze({ purpose: AGENT_SEAL_PURPOSE.skillEvals, maxBytes: 64 * KB }),
});
/** Folders under <root>/memory that hold hook-written logs, not sealed records. */
export const LOG_STORES = Object.freeze(["skill-usage"]);

const SEG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const isSeg = (s) => typeof s === "string" && SEG_RE.test(s) && !s.includes("..");
const WIN = process.platform === "win32";
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

export class StoreRefusal extends Error {
  constructor(reason, detail = "") {
    super(`packs store: ${reason}${detail ? ` (${detail})` : ""}`);
    this.name = "StoreRefusal";
    this.reason = reason;
  }
}
const refuse = (reason, detail) => {
  throw new StoreRefusal(reason, detail);
};

const spec = (store) => (Object.hasOwn(RECORD_STORES, store) ? RECORD_STORES[store] : refuse("unknown store", String(store).slice(0, 40)));

/** → { dir, file, rel, segs } for a record, or throws on a name that isn't a plain segment. `name` is without the extension. */
function locate(root, store, projectKey, name) {
  spec(store);
  if (!isSeg(projectKey)) refuse("bad project key");
  if (!isSeg(name)) refuse("bad record name");
  const dir = path.join(root, "memory", store, projectKey);
  return { dir, file: path.join(dir, `${name}.json`), rel: `${store}/${projectKey}/${name}.json` };
}

/** The base every check measures from: the root's real path (the root itself may sit behind a link the user made). */
function realBase(root) {
  try {
    return fs.realpathSync.native(root);
  } catch {
    return refuse("no root");
  }
}
const inside = (base, p) => p === base || p.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

/**
 * Walk folders below the root, one lstat per segment: each must be a real folder (made when `create`), never a link. → the real
 * path, or null when a folder is absent and `create` is not set. Throws StoreRefusal for a link, a non-folder or a way out of the root.
 * (stores.mjs uses it too, so forget and purge never delete through a link.)
 */
export function walkInside(root, segs, { create = false } = {}) {
  if (!Array.isArray(segs) || !segs.every(isSeg)) refuse("bad path segment");
  const base = realBase(root);
  let cur = base;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    let st = null;
    try {
      st = fs.lstatSync(cur);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    if (!st) {
      if (!create) return null;
      try {
        fs.mkdirSync(cur, { mode: 0o700 });
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
      st = fs.lstatSync(cur);
    }
    if (st.isSymbolicLink()) refuse("a link in the path", seg);
    if (!st.isDirectory()) refuse("not a folder", seg);
  }
  const real = fs.realpathSync.native(cur);
  if (!inside(base, real)) refuse("outside the root");
  return real;
}
const walkDirs = (root, store, projectKey, { create }) => walkInside(root, ["memory", store, projectKey], { create });

/**
 * Write a text file inside the root: the folders are walked link-safe (made when missing), the text goes to a random-named temp file
 * opened O_CREAT|O_EXCL|O_NOFOLLOW at 0600, fsynced, and renamed over the target. The target must be absent or a plain file with
 * one link; the real folder is checked again right before the rename. → { file }
 */
export function writeTextInside(root, dirSegs, fileName, text, { maxBytes = Infinity } = {}) {
  if (!isSeg(fileName)) refuse("bad file name");
  if (Buffer.byteLength(text) > maxBytes) refuse("record too large", `${maxBytes} bytes`);
  const dir = walkInside(root, dirSegs, { create: true });
  const file = path.join(dir, fileName);
  const base = realBase(root);
  // An existing target must be a plain file with one link (rename would replace it, but a link here means somebody planted it).
  const check = () => {
    let st = null;
    try {
      st = fs.lstatSync(file);
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
    if (st.isSymbolicLink() || !st.isFile()) refuse("target is not a plain file");
    if (st.nlink > 1) refuse("target has other links"); // (0: another writer replaced it just now)
    return st;
  };
  check();
  const tmp = path.join(dir, `.${fileName}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  let fd = null;
  try {
    fd = fs.openSync(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | O_NOFOLLOW, 0o600);
    if (!WIN) fs.fchmodSync(fd, 0o600);
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    // The folder may have been swapped for a link while the temp file was written: look again right before the rename.
    const again = fs.realpathSync.native(dir);
    if (again !== dir || !inside(base, again)) refuse("outside the root");
    check();
    fs.renameSync(tmp, file);
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink() || !st.isFile() || st.nlink > 1) refuse("target changed during the write", `${st.isFile() ? "file" : "not a file"}, ${st.nlink} links`);
    if (!WIN && (st.mode & 0o077) !== 0) refuse("target is not private");
  } catch (e) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
    try {
      fs.rmSync(tmp, { force: true });
    } catch {}
    throw e;
  }
  return { file };
}

/**
 * Read a text file inside the root: folders walked link-safe, the file opened O_NOFOLLOW, a plain file with at most one link, no larger
 * than `maxBytes`. → { ok: true, text } or { ok: false, reason } with reason "absent" | "link" | "not-a-file" | "hard-link" | "oversize" | "unreadable".
 */
export function readTextInside(root, dirSegs, fileName, { maxBytes }) {
  if (!isSeg(fileName)) refuse("bad file name");
  let dir;
  try {
    dir = walkInside(root, dirSegs, { create: false });
  } catch (e) {
    if (e instanceof StoreRefusal) return { ok: false, reason: e.reason === "a link in the path" ? "link" : "not-a-file" };
    return { ok: false, reason: "unreadable" };
  }
  if (!dir) return { ok: false, reason: "absent" };
  const file = path.join(dir, fileName);
  let fd = null;
  try {
    const lst = fs.lstatSync(file);
    if (lst.isSymbolicLink()) return { ok: false, reason: "link" };
    if (!lst.isFile()) return { ok: false, reason: "not-a-file" };
    fd = fs.openSync(file, fs.constants.O_RDONLY | O_NOFOLLOW);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return { ok: false, reason: "not-a-file" };
    // (a file replaced since it was opened reports 0 links: its bytes are still checked by the seal)
    if (st.nlink > 1) return { ok: false, reason: "hard-link" };
    if (st.size > maxBytes) return { ok: false, reason: "oversize" };
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) {
      const n = fs.readSync(fd, buf, got, st.size - got, got);
      if (n <= 0) break;
      got += n;
    }
    return { ok: true, text: buf.subarray(0, got).toString("utf8") };
  } catch (e) {
    return { ok: false, reason: e?.code === "ENOENT" ? "absent" : e?.code === "ELOOP" ? "link" : "unreadable" };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

// A record is bound to where it lives (store, project, name) and nothing else: the MAC does not say how new it is. An older sealed
// copy put back in the same place still verifies. Nothing the packs record needs more than that ("a record exists"); a gate or an
// approval that must not be replayed carries a sealed counter of its own (plan part PL2), the way protectEpoch does for the
// self-protection switch, and the user-seal records of the plan (approval, map accepted) are never kept here.

/** The record as the file holds it: format 1 and a MAC bound to its place. */
const bindOf = (rel) => `v1:${rel}`;

/** The record as JSON would store it (undefined fields dropped), refusing what JSON would change (NaN, Infinity) or can't hold (BigInt). */
function normalise(record) {
  try {
    return normaliseRecord(record);
  } catch (e) {
    return refuse("record can't be stored as JSON", String(e?.message ?? e).slice(0, 80));
  }
}

/**
 * Write one record (the seal and `format` are added). Atomic, 0600, links refused. → { file }
 * Throws StoreRefusal for a bad name, a link, a hard link, an oversize record, a value JSON can't keep exactly (BigInt, NaN, Infinity)
 * or a path that leaves the root.
 */
export function writeRecord(root, store, projectKey, name, record) {
  const { purpose, maxBytes } = spec(store);
  const { rel } = locate(root, store, projectKey, name);
  if (!record || typeof record !== "object" || Array.isArray(record)) refuse("a record is an object");
  const clean = normalise(record);
  // Look at the folders before the seal: signing makes the key on first use, and that must not happen through a link.
  walkDirs(root, store, projectKey, { create: false });
  // Seal and write under the key lock: a purge that checks "no record is left" and then deletes the key must not interleave with a record
  // sealed in between (it would lose its key). Fails open: a lock that cannot be had in time does not stop a write.
  return withKeyLock(root, () => {
    const sealed = sealAgent({ ...clean, format: RECORD_FORMAT }, purpose, { root, bind: bindOf(rel) });
    return writeTextInside(root, ["memory", store, projectKey], `${name}.json`, `${JSON.stringify(sealed)}\n`, { maxBytes });
  }, { failOpen: true, waitMs: WRITER_LOCK_WAIT_MS() });
}

const KEY_LOCK_FILE = "key.lock";
/** How long a hook-path writer waits for the lock before it writes anyway (the purge fails closed, so that is still safe). The env knob is for tests. */
const WRITER_LOCK_WAIT_MS = () => (Number.isFinite(Number(process.env.AD_PACKS_WRITER_LOCK_WAIT_MS)) && Number(process.env.AD_PACKS_WRITER_LOCK_WAIT_MS) > 0 ? Number(process.env.AD_PACKS_WRITER_LOCK_WAIT_MS) : 200);
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pidAlive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM"; // another user's process is alive; only ESRCH says gone
  }
};

/** What is at the lock's place: null (none), or { kind: "file"|"other", holder, ageMs }. A lock is held by { pid, token, time } in the file. */
function lockInfo(file) {
  let st;
  try {
    st = fs.lstatSync(file);
  } catch {
    return null;
  }
  if (!st.isFile() || st.nlink !== 1 || st.size > 512) return { kind: "other", holder: null, ageMs: Date.now() - st.mtimeMs };
  let holder = null;
  try {
    const h = JSON.parse(fs.readFileSync(file, "utf8"));
    if (h && typeof h === "object") holder = h;
  } catch {
    holder = null; // empty or half-written: judged by its age
  }
  return { kind: "file", holder, ageMs: Date.now() - st.mtimeMs };
}

/** Is a lock at its place a crashed or abandoned holder's? Its pid is gone, or it is older than staleMs (a writer holds it for milliseconds). */
const lockIsStale = (info, staleMs) => info.ageMs > staleMs || (info.holder?.pid !== undefined && !pidAlive(info.holder.pid));

/**
 * What a doctor says about the lock: null when there is none, or it is a live holder's; else a plain sentence (a lock that is not a
 * file, or a stale one). The purge keeps the key while it cannot take the lock.
 */
export function keyLockProblem(root, { staleMs = 5000 } = {}) {
  try {
    const dir = walkInside(root, ["state", "packs"]);
    if (!dir) return null;
    const file = path.join(dir, KEY_LOCK_FILE);
    const info = lockInfo(file);
    if (!info) return null;
    if (info.kind === "other") return "state/packs/key.lock is not a plain file (a folder or a link): remove it by hand, or the packs' key can never be purged";
    if (lockIsStale(info, staleMs)) return "state/packs/key.lock is left by a process that is gone: the next write or purge takes it over";
    return null;
  } catch {
    return null;
  }
}

/**
 * Run fn holding the packs' key lock (state/packs/key.lock, made with O_EXCL, holding { pid, token, time }).
 * A lock is taken over only when it is a plain file and stale (its pid is gone, or it is older than staleMs): it is renamed away under a
 * unique name, then made again with O_EXCL, so of several waiters exactly one holds it. The holder removes it only while its own token
 * is still in it. A lock that is not a file (a folder, a link) is never taken over: it blocks, and is named.
 * → { ran, value, reason }. Without failOpen, fn does not run when the lock cannot be had in `waitMs` (reason says why); with failOpen it
 * runs anyway (the writers: a purge fails closed, so a writer that runs unlocked is still safe).
 */
export function withKeyLockDetailed(root, fn, { waitMs = 3000, failOpen = false, staleMs = 5000 } = {}) {
  let file = null;
  let mine = null;
  let reason = null;
  try {
    file = path.join(walkInside(root, ["state", "packs"], { create: true }), KEY_LOCK_FILE);
    const token = randomBytes(8).toString("hex");
    const body = JSON.stringify({ pid: process.pid, token, time: Date.now() });
    const until = Date.now() + waitMs;
    for (;;) {
      try {
        const fd = fs.openSync(file, "wx", 0o600);
        try {
          fs.writeSync(fd, body);
        } finally {
          fs.closeSync(fd);
        }
        mine = token;
        break;
      } catch (e) {
        if (e?.code !== "EEXIST") {
          reason = `the lock could not be made (${e?.code ?? "error"})`;
          break;
        }
      }
      const info = lockInfo(file);
      if (info?.kind === "other") {
        reason = "state/packs/key.lock is not a plain file";
        break; // never taken over: waiting would not clear it
      }
      if (info && lockIsStale(info, staleMs)) {
        // Take over: rename it away under a unique name (one waiter wins the rename), check it is the one judged stale, remove it.
        const away = `${file}.stale-${process.pid}-${randomBytes(4).toString("hex")}`;
        try {
          fs.renameSync(file, away);
          const took = lockInfo(away);
          if (took && !lockIsStale(took, staleMs)) {
            try {
              fs.linkSync(away, file); // it was a fresh lock made meanwhile: put it back (fails if another already holds the place)
            } catch {
              // the place is taken again: that holder's lock is gone with the rename; the next write or purge sorts it out
            }
          }
          fs.rmSync(away, { force: true });
        } catch {
          // another waiter took it over first, or it cannot be renamed: look again
        }
        continue;
      }
      if (Date.now() >= until) {
        reason = "the key lock was busy";
        break;
      }
      sleepMs(10);
    }
  } catch (e) {
    reason = `the key lock is unavailable (${e?.code ?? e?.message ?? "error"})`;
  }
  if (mine === null && !failOpen) return { ran: false, value: undefined, reason };
  try {
    return { ran: true, value: fn(), reason: mine === null ? reason : null };
  } finally {
    if (mine !== null) {
      try {
        const now = JSON.parse(fs.readFileSync(file, "utf8"));
        if (now?.token === mine) fs.unlinkSync(file);
      } catch {
        // already gone, or no longer ours
      }
    }
  }
}

/** withKeyLockDetailed's value; undefined when fn did not run. The writers use this with a short wait. */
export const withKeyLock = (root, fn, opts) => withKeyLockDetailed(root, fn, opts).value;

/**
 * Read one record. → { ok: true, record } or { ok: false, reason } with reason one of
 * "absent" | "link" | "not-a-file" | "hard-link" | "oversize" | "unreadable" | "bad-format" | "bad-seal".
 * Never throws for a file that is wrong; a bad name still throws (a programming error).
 */
export function readRecordChecked(root, store, projectKey, name) {
  const { purpose, maxBytes } = spec(store);
  const { rel } = locate(root, store, projectKey, name);
  const r = readTextInside(root, ["memory", store, projectKey], `${name}.json`, { maxBytes });
  if (!r.ok) return r;
  let rec;
  try {
    rec = JSON.parse(r.text);
  } catch {
    return { ok: false, reason: "bad-format" };
  }
  if (!rec || typeof rec !== "object" || Array.isArray(rec) || rec.format !== RECORD_FORMAT) return { ok: false, reason: "bad-format" };
  if (!verifyAgent(rec, purpose, { root, bind: bindOf(rel) })) return { ok: false, reason: "bad-seal" };
  return { ok: true, record: rec };
}

/** The record, or null (a record that fails any check reads as absent). */
export const readRecord = (root, store, projectKey, name) => {
  const r = readRecordChecked(root, store, projectKey, name);
  return r.ok ? r.record : null;
};

/** The record names (without `.json`) in one project's folder, sorted; plain files only, never a link. [] when there is none. */
export function listRecords(root, store, projectKey, { limit = 500 } = {}) {
  spec(store);
  if (!isSeg(projectKey)) refuse("bad project key");
  let dir;
  try {
    dir = walkDirs(root, store, projectKey, { create: false });
  } catch {
    return [];
  }
  if (!dir) return [];
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.isSymbolicLink() && d.name.endsWith(".json") && isSeg(d.name.slice(0, -5)))
      .map((d) => d.name.slice(0, -5))
      .sort()
      .slice(0, limit);
  } catch {
    return [];
  }
}

/** The project keys that have a folder in one store (plain folders only; nothing through a link). */
export function listProjects(root, store) {
  spec(store);
  try {
    const dir = walkInside(root, ["memory", store]);
    if (!dir) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.isSymbolicLink() && isSeg(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

/** The record plus where it lives: for tools that need the file (undo, doctor). */
export const recordPath = (root, store, projectKey, name) => locate(root, store, projectKey, name).file;
