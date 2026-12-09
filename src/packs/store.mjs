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
import { AGENT_SEAL_PURPOSE, sealAgent, verifyAgent } from "../security/agent-seal.mjs";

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

/** Walk memory/<store>/<projectKey> below the root: every segment must be a real folder (made when `create`), never a link. → real dir */
function walkDirs(root, store, projectKey, { create }) {
  const base = realBase(root);
  let cur = base;
  for (const seg of ["memory", store, projectKey]) {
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

/** The record as the file holds it: format 1 and a MAC bound to its place. */
const bindOf = (rel) => `v1:${rel}`;

/**
 * Write one record (the seal and `format` are added). Atomic, 0600, links refused. → { file }
 * Throws StoreRefusal for a bad name, a link, a hard link, an oversize record or a path that leaves the root.
 */
export function writeRecord(root, store, projectKey, name, record) {
  const { purpose, maxBytes } = spec(store);
  const { rel } = locate(root, store, projectKey, name);
  if (!record || typeof record !== "object" || Array.isArray(record)) refuse("a record is an object");
  // Look at the folders before the seal: signing makes the key on first use, and that must not happen through a link.
  walkDirs(root, store, projectKey, { create: false });
  const sealed = sealAgent({ ...record, format: RECORD_FORMAT }, purpose, { root, bind: bindOf(rel) });
  const text = `${JSON.stringify(sealed)}\n`;
  if (Buffer.byteLength(text) > maxBytes) refuse("record too large", `${store}: ${maxBytes} bytes`);
  const dir = walkDirs(root, store, projectKey, { create: true });
  const file = path.join(dir, `${name}.json`);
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
  const tmp = path.join(dir, `.${name}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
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
 * Read one record. → { ok: true, record } or { ok: false, reason } with reason one of
 * "absent" | "link" | "not-a-file" | "hard-link" | "oversize" | "unreadable" | "bad-format" | "bad-seal".
 * Never throws for a file that is wrong; a bad name still throws (a programming error).
 */
export function readRecordChecked(root, store, projectKey, name) {
  const { purpose, maxBytes } = spec(store);
  const { rel } = locate(root, store, projectKey, name);
  let dir;
  try {
    dir = walkDirs(root, store, projectKey, { create: false });
  } catch (e) {
    if (e instanceof StoreRefusal) return { ok: false, reason: e.reason === "a link in the path" ? "link" : "not-a-file" };
    return { ok: false, reason: "unreadable" };
  }
  if (!dir) return { ok: false, reason: "absent" };
  const file = path.join(dir, `${name}.json`);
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
    let rec;
    try {
      rec = JSON.parse(buf.subarray(0, got).toString("utf8"));
    } catch {
      return { ok: false, reason: "bad-format" };
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec) || rec.format !== RECORD_FORMAT) return { ok: false, reason: "bad-format" };
    if (!verifyAgent(rec, purpose, { root, bind: bindOf(rel) })) return { ok: false, reason: "bad-seal" };
    return { ok: true, record: rec };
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

/** The project keys that have a folder in one store (plain folders only). */
export function listProjects(root, store) {
  spec(store);
  try {
    const base = realBase(root);
    const dir = path.join(base, "memory", store);
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return [];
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
