// The one checked writer for a project's memory file (activeContext.md / MEMORY.md / user.md).
//
// A repository can ship `.claude/memory/MEMORY.md` as a link (or `.claude` itself) that points at a file
// the user owns, ~/.claude/CLAUDE.md for one. Approving a learning must never write through it. So every
// write to a memory file goes through here:
//
//   * the file and every folder from an allowed root down to it is looked at with lstat: a link anywhere
//     refuses the write (the root itself may be a link, as /tmp is on some systems; it is resolved once);
//   * the real path must sit inside an allowed root: this project's data folder, the project, or the
//     project's own folder under the Claude config dir (projects/<encoded path>), never all of projects/;
//   * an append opens the file with O_NOFOLLOW (and re-checks what it opened); a rewrite is a temp file in
//     the same folder renamed over the file, after the file's hash is checked again;
//   * a file with more than one hard link is refused too (a hard link is no symlink, but it is the same file).
//
// Sync on purpose: the digest, the review and the wrap-up apply all call it, some of them sync.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { claudeProjectDir, projectDataDir } from "./project-dir.mjs";

const NOFOLLOW = typeof fs.constants.O_NOFOLLOW === "number" ? fs.constants.O_NOFOLLOW : 0;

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
const within = (root, child) => {
  const r = path.relative(root, child);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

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

/**
 * May `file` be written as a memory file of `cwd`? Judged without following anything.
 * → { ok:true, file, real, root } or { ok:false, why }
 */
export function checkMemoryFile(file, { cwd, env = process.env, roots } = {}) {
  const abs = path.resolve(String(file ?? ""));
  const base = path.basename(abs);
  // The user-wide file (~/.agent-daemon/user.md): the user's own folder; the file itself must be plain.
  if (base === "user.md") return plain(abs, abs, null);
  if (!cwd && !roots) {
    // No project to judge by (a caller that only has the file): the usual names only, and the file and its two folders no links.
    if (!/^(activeContext|MEMORY)\.md$/.test(base)) return { ok: false, why: "not a memory file name" };
    for (const d of [abs, path.dirname(abs), path.dirname(path.dirname(abs))]) {
      if (lstat(d)?.isSymbolicLink()) return { ok: false, why: `${d} is a link: a memory file is not written through a link` };
    }
    return plain(abs, abs, null);
  }
  const list = roots ?? memoryRoots(cwd, env);
  for (const r of list) {
    const root = path.resolve(r.dir);
    if (abs === root || !within(root, abs)) continue;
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
  if (r !== null && r !== want && realRoot) return { ok: false, why: "the memory file's real place differs from where it is named" };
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

/** Append `text` to the memory file (created when missing). Throws MemoryFileRefused; never follows a link. */
export function appendMemoryFile(file, text, opts = {}) {
  const c = must(file, opts);
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  // The folders just made are checked once more: nothing between the check and the open turned into a link.
  const again = must(file, opts);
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
    fs.writeSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
  return again;
}

/**
 * Replace the memory file's text: a temp file in the same folder, renamed over it. `expectSha`: the file must
 * still hash to this just before the rename.
 */
export function replaceMemoryFile(file, text, { expectSha, ...opts } = {}) {
  const c = must(file, opts);
  const tmp = `${c.file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  const st = lstat(c.file);
  fs.writeFileSync(tmp, text, { mode: st ? st.mode & 0o777 : 0o644, flag: "wx" });
  try {
    must(file, opts);
    if (expectSha !== undefined) {
      let now = null;
      try {
        now = fs.readFileSync(c.file, "utf8");
      } catch {
        // gone
      }
      if (now === null || createHash("sha256").update(now).digest("hex") !== expectSha) throw new MemoryFileRefused("the memory file changed while it was being written", "CHANGED");
    }
    fs.renameSync(tmp, c.file);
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
