// The one checked writer for a project's memory file (activeContext.md / MEMORY.md / user.md).
//
// A repository can ship `.claude/memory/MEMORY.md` (or `.claude/memory`) as a link to a file the user owns,
// ~/.claude/CLAUDE.md for one. Approving a learning must never write through it. So every write to a memory
// file goes through here:
//
//   * the file and every folder from an allowed root down to it is looked at with lstat: a link anywhere
//     refuses the write (the root itself may be a link, as /tmp is on some systems; it is resolved once);
//   * the real path must sit inside an allowed root: this project's data folder, the project, or the
//     project's own folder under the Claude config dir (projects/<encoded path>), never all of projects/;
//   * the user-wide file is exactly <ad root>/user.md (or ~/.agent-daemon/user.md) with a parent that is no
//     link: a file called user.md anywhere else goes through the normal walk;
//   * an append opens the file with O_NOFOLLOW and then checks what it opened (same file, same real place);
//     a rewrite is a temp file in the same folder renamed over the file, after the file's hash and the
//     folder's identity are checked again;
//   * a file with more than one hard link is refused too (a hard link is no symlink, but it is the same file).
//
// What is left: Node has no openat/renameat, so between the last check and the open (or the rename) a local
// process that can already write the project's folders could still swap a folder for a link. The re-checks
// after the open and right before the rename shrink that window to a few syscalls and make a swap that
// lands in it fail loudly instead of writing elsewhere; they can't close it. An attacker who can race a
// folder swap has the user's account already.
//
// Sync on purpose: the digest, the review and the wrap-up apply all call it, some of them sync.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../ad-root.mjs";
import { claudeProjectDir, projectDataDir } from "./project-dir.mjs";

const NOFOLLOW = typeof fs.constants.O_NOFOLLOW === "number" ? fs.constants.O_NOFOLLOW : 0;
// Paths compare without case on Windows and macOS (their file systems usually don't tell "A" from "a").
const FOLD = process.platform === "win32" || process.platform === "darwin";
const fold = (p) => (FOLD ? p.toLowerCase() : p);

export class MemoryFileRefused extends Error {
  constructor(message, code = "MEMORY_FILE_REFUSED") {
    super(message);
    this.code = code;
  }
}

const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
};
const lstat = (p) => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};
// `child` is root or below it. ".." as a whole component leaves; a name that merely starts with dots ("..cache") doesn't.
const within = (root, child) => {
  const r = path.relative(fold(root), fold(child));
  return r === "" || (r !== ".." && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
};
const samePath = (a, b) => fold(path.resolve(a)) === fold(path.resolve(b));

/**
 * The roots a project's memory file may sit under. `strict`: the root folder itself must not be a link
 * either (the project's folder under ~/.claude/projects is made by Claude Code, never a link).
 */
export function memoryRoots(cwd, env = process.env) {
  const project = path.resolve(cwd);
  return [
    { dir: path.resolve(projectDataDir(project, { env })), strict: false },
    { dir: project, strict: false },
    { dir: path.resolve(claudeProjectDir(project, env)), strict: true }
  ];
}

/** The only places the user-wide memory file may be: <ad root>/user.md and ~/.agent-daemon/user.md. */
export function userFilePaths(env = process.env) {
  const home = env.HOME || env.USERPROFILE || os.homedir();
  return [...new Set([path.join(adRoot({ env }), "user.md"), path.join(home, ".agent-daemon", "user.md")])];
}

/**
 * May `file` be written as a memory file of `cwd`? Judged without following anything.
 * `userFiles`: the exact paths that count as the user-wide file (default userFilePaths()).
 * → { ok:true, file, real, root } or { ok:false, why }
 */
export function checkMemoryFile(file, { cwd, env = process.env, roots, userFiles } = {}) {
  const abs = path.resolve(String(file ?? ""));
  const base = path.basename(abs);
  // The user-wide file: exactly the ad root's user.md, in a folder that is no link, itself a plain file.
  if ((userFiles ?? userFilePaths(env)).some((u) => samePath(u, abs))) {
    if (lstat(path.dirname(abs))?.isSymbolicLink()) return { ok: false, why: `${path.dirname(abs)} is a link: a memory file is not written through a link` };
    return plain(abs, abs, null);
  }
  if (!cwd && !roots) {
    // No project to judge by (a caller that only has the file): the usual names only, and the file and every folder above it no links.
    if (!/^(activeContext|MEMORY)\.md$/.test(base)) return { ok: false, why: "not a memory file name" };
    for (let d = abs; ; d = path.dirname(d)) {
      if (lstat(d)?.isSymbolicLink()) return { ok: false, why: `${d} is a link: a memory file is not written through a link` };
      if (path.dirname(d) === d) break;
    }
    return plain(abs, abs, null);
  }
  const list = roots ?? memoryRoots(cwd, env);
  for (const r of list) {
    const root = path.resolve(r.dir);
    if (samePath(abs, root) || !within(root, abs)) continue;
    const realRoot = real(root) ?? root;
    if (r.strict) {
      const st = lstat(root);
      if (st?.isSymbolicLink()) return { ok: false, why: `${root} is a link: a memory file is not written through it` };
    }
    // lstat every component below the root, parents first; a missing one ends the walk (the write creates the rest).
    const parts = path.relative(root, abs).split(path.sep);
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      cur = path.join(cur, parts[i]);
      const st = lstat(cur);
      if (!st) break;
      if (st.isSymbolicLink()) return { ok: false, why: `${cur} is a link: a memory file is not written through a link` };
      if (i < parts.length - 1 && !st.isDirectory()) return { ok: false, why: `${cur} is not a folder` };
    }
    return plain(abs, path.join(realRoot, path.relative(root, abs)), realRoot);
  }
  return { ok: false, why: "the memory file is outside the folders a memory write may reach (this project's data folder, the project, its own folder under the Claude config dir)" };
}

// The file itself: a plain, single-link file or not there yet; its real path stays under the real root.
function plain(abs, expectedReal, realRoot) {
  const st = lstat(abs);
  if (st) {
    if (st.isSymbolicLink() || !st.isFile()) return { ok: false, why: "the memory file is not a plain file" };
    if (st.nlink > 1 && process.platform !== "win32") return { ok: false, why: "the memory file has more than one hard link" };
  }
  const r = st ? real(abs) : real(path.dirname(abs));
  const want = st ? expectedReal : path.dirname(expectedReal);
  if (r !== null && realRoot && !within(realRoot, r)) return { ok: false, why: "the memory file's real place is outside the folders a memory write may reach" };
  if (r !== null && realRoot && fold(r) !== fold(want)) return { ok: false, why: "the memory file's real place differs from where it is named" };
  return { ok: true, file: abs, real: st ? r : path.join(r ?? path.dirname(abs), path.basename(abs)), root: realRoot };
}

/** The destination as the review shows it: the file, and where it really is when that differs. */
export function memoryDestination(file, opts) {
  const c = checkMemoryFile(file, opts);
  if (!c.ok) return { ok: false, file: path.resolve(String(file ?? "")), why: c.why };
  return { ok: true, file: c.file, real: c.real, text: c.real === c.file ? c.file : `${c.file} (really ${c.real})` };
}

const must = (file, opts) => {
  const c = checkMemoryFile(file, opts);
  if (!c.ok) throw new MemoryFileRefused(c.why, "OUTSIDE");
  return c;
};

// The folder's identity (device and inode): the same folder at the second look as at the first.
const dirIdentity = (file) => {
  const st = lstat(path.dirname(file));
  return st ? `${st.dev}:${st.ino}` : null;
};

/** Append `text` to the memory file (created when missing). Throws MemoryFileRefused; never follows a link. */
export function appendMemoryFile(file, text, opts = {}) {
  const c = must(file, opts);
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  // The folders just made are checked once more: nothing between the check and the open turned into a link.
  const again = must(file, opts);
  const dir = dirIdentity(again.file);
  let fd;
  try {
    fd = fs.openSync(again.file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | NOFOLLOW, 0o644);
  } catch (e) {
    if (e.code === "ELOOP") throw new MemoryFileRefused("the memory file is a link", "OUTSIDE");
    throw e;
  }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || (st.nlink > 1 && process.platform !== "win32")) throw new MemoryFileRefused("the memory file is not a plain single-link file", "OUTSIDE");
    // What was opened is what was checked: the folder is the same folder, the path still leads to this very file, in the same real place.
    const now = lstat(again.file);
    const there = real(again.file);
    if (dirIdentity(again.file) !== dir || !now || now.ino !== st.ino || now.dev !== st.dev || (there !== null && again.real && fold(there) !== fold(again.real))) {
      throw new MemoryFileRefused("the memory file's folder changed while it was being opened", "CHANGED");
    }
    fs.writeSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
  return again;
}

/**
 * Replace the memory file's text: a temp file in the same folder, renamed over it. `expectSha`: the file must
 * still hash to this just before the rename; the folder must still be the one the temp file was made in.
 */
export function replaceMemoryFile(file, text, { expectSha, ...opts } = {}) {
  const c = must(file, opts);
  const tmp = `${c.file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  const st = lstat(c.file);
  const dir = dirIdentity(c.file);
  fs.writeFileSync(tmp, text, { mode: st ? st.mode & 0o777 : 0o644, flag: "wx" });
  try {
    // Every parent is looked at again right before the rename, and the folder must be the same one.
    const last = must(file, opts);
    if (dirIdentity(last.file) !== dir) throw new MemoryFileRefused("the memory file's folder changed while it was being written", "CHANGED");
    if (expectSha !== undefined) {
      let now = null;
      try {
        now = fs.readFileSync(last.file, "utf8");
      } catch {
        // gone
      }
      if (now === null || createHash("sha256").update(now).digest("hex") !== expectSha) throw new MemoryFileRefused("the memory file changed while it was being written", "CHANGED");
    }
    fs.renameSync(tmp, last.file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return c;
}

/** Read a memory file as text, only when it passes the same check (a link is not read either). null when missing or refused. */
export function readMemoryFile(file, opts = {}) {
  const c = checkMemoryFile(file, opts);
  if (!c.ok) return null;
  try {
    return fs.readFileSync(c.file, "utf8");
  } catch {
    return null;
  }
}
