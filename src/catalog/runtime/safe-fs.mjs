// File work of an install: nothing is read or written through a link, a file lands whole, and a skill
// folder changes by renaming a staged copy over it, so a stopped run never leaves half an item.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const STAGING = ".catalog-staging";
/** Where a folder that could not go back is left, beside the skill folder's parent. */
const KEPT = "catalog-kept";
const FILE_MAX = 1024 * 1024;
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

/** A path that may not be written: a link, a non-folder on the way, or a way out. */
export class PathRefused extends Error {
  constructor(message) {
    super(message);
    this.name = "PathRefused";
  }
}

export const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

/** A relative "/" path that stays where it starts. */
export const isRel = (p) => typeof p === "string" && p !== "" && p.split("/").every((s) => s && s !== "." && s !== ".." && !/[\\:\0]/.test(s));

export function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    if (e.code === "ENOTDIR") throw new PathRefused(`${file}: a part of the path is not a folder`);
    throw e;
  }
}

/** The real path of a folder that may not exist yet: the part that exists is resolved. */
export function realFolder(dir) {
  const rest = [];
  let cur = path.resolve(dir);
  while (!lstat(cur) && path.dirname(cur) !== cur) {
    rest.unshift(path.basename(cur));
    cur = path.dirname(cur);
  }
  return path.join(fs.realpathSync.native(cur), ...rest);
}

/**
 * The path of `rel` below `anchor` -> { file, stat | null }. The anchor itself may sit behind a link
 * its owner made; nothing below it may be one.
 */
export function below(anchor, rel) {
  if (!isRel(rel)) throw new PathRefused(`${rel}: not a path inside the folder`);
  let file = realFolder(anchor);
  const segs = rel.split("/");
  let stat = null;
  for (const [i, seg] of segs.entries()) {
    file = path.join(file, seg);
    stat = lstat(file);
    if (!stat) return { file: path.join(file, ...segs.slice(i + 1)), stat: null };
    if (stat.isSymbolicLink()) throw new PathRefused(`${file} is a link; the catalog does not follow links`);
    if (i < segs.length - 1 && !stat.isDirectory()) throw new PathRefused(`${file} is not a folder`);
  }
  return { file, stat };
}

/** A plain file's text below `anchor`, or null when there is none. */
export function readBelow(anchor, rel) {
  const { file, stat } = below(anchor, rel);
  if (!stat) return null;
  if (!stat.isFile() || stat.size > FILE_MAX) throw new PathRefused(`${file} is not a plain file the catalog can read`);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | O_NOFOLLOW);
  try {
    return fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
}

/** Write one file below `anchor`, whole or not at all. */
export function writeBelow(anchor, rel, text) {
  const { file, stat } = below(anchor, rel);
  if (stat && !stat.isFile()) throw new PathRefused(`${file} is not a plain file`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(5).toString("hex")}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: "wx", mode: stat ? stat.mode & 0o777 : 0o644 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Write a file only where there is none: never over one the user made. */
export function createBelow(anchor, rel, text) {
  const { file } = below(anchor, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(5).toString("hex")}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: "wx", mode: 0o644 });
    try {
      fs.linkSync(tmp, file); // fails when the target exists
    } catch (e) {
      if (e.code === "EEXIST") throw e;
      fs.writeFileSync(file, text, { flag: "wx", mode: 0o644 }); // no hard links on this file system
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

export const removeTree = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });

/** Remove a folder only when it is empty. -> whether it went. */
export function removeIfEmpty(dir) {
  try {
    if (!lstat(dir)?.isDirectory()) return false;
    fs.rmdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

/** How many folders above and at `dir` do not exist yet (removed again on uninstall). */
export function missingLevels(dir) {
  let n = 0;
  for (let cur = dir; !lstat(cur) && path.dirname(cur) !== cur; cur = path.dirname(cur)) n++;
  return n;
}

export function removeMade(dir, levels) {
  for (let cur = dir, i = 0; i < levels; i++, cur = path.dirname(cur)) if (!removeIfEmpty(cur)) break;
}

/** True when a write below `dir` would be allowed by the file system. */
export function writable(dir) {
  let cur = path.resolve(dir);
  while (!fs.existsSync(cur) && path.dirname(cur) !== cur) cur = path.dirname(cur);
  try {
    fs.accessSync(cur, fs.constants.W_OK);
    return fs.statSync(cur).isDirectory();
  } catch {
    return false;
  }
}

function stagingRoot(dir) {
  const staging = path.join(dir, STAGING);
  const stat = lstat(staging);
  if (stat && (stat.isSymbolicLink() || !stat.isDirectory())) throw new PathRefused(`${staging} is not a plain folder`);
  return staging;
}

/** Move a folder somewhere the user sees it, beside `dir` so the host does not load it as a skill. */
function setAside(dir, from, name) {
  for (let n = 1; ; n++) {
    const { file, stat } = below(path.dirname(dir), `${KEPT}/${n === 1 ? name : `${name}-${n}`}`);
    if (stat) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.renameSync(from, file);
    return file;
  }
}

/**
 * Finish what a stopped run left in `dir`: a folder that was moved aside and not replaced goes back,
 * and staged leftovers go. A moved folder is deleted only when its replacement is known to have
 * landed (the staged copy is gone); else it is kept. -> the paths kept. Only under the write lock.
 */
export function recoverStaging(dir) {
  const staging = stagingRoot(dir);
  if (!lstat(staging)) return [];
  const kept = [];
  const names = fs.readdirSync(staging).sort((a, b) => Number(b.endsWith(".old")) - Number(a.endsWith(".old")));
  for (const name of names) {
    const left = path.join(staging, name);
    const of = name.endsWith(".old") ? name.slice(0, -4) : null;
    const target = of && path.join(dir, of);
    if (target && !lstat(target)) fs.renameSync(left, target);
    else if (target && lstat(path.join(staging, of))) kept.push(setAside(dir, left, of));
    else removeTree(left);
  }
  removeIfEmpty(staging);
  return kept;
}

/**
 * Make `<dir>/<name>` hold `files` (rel -> text) and no longer `remove`, keeping every other file in
 * it. The new folder is staged beside it and renamed over. `step` is called between the renames.
 */
export function swapFolder(dir, name, { files, remove = [] }, { step = () => {} } = {}) {
  if (!isRel(name) || name.includes("/")) throw new PathRefused(`${name}: not a folder name`);
  fs.mkdirSync(dir, { recursive: true });
  const { file: target, stat } = below(dir, name);
  if (stat && !stat.isDirectory()) throw new PathRefused(`${target} is not a folder`);
  recoverStaging(path.dirname(target));
  const staged = path.join(path.dirname(target), STAGING, name);
  const old = `${staged}.old`;
  fs.mkdirSync(path.dirname(staged), { recursive: true });
  if (stat) fs.cpSync(target, staged, { recursive: true, verbatimSymlinks: true });
  else fs.mkdirSync(staged);
  for (const rel of remove) {
    const at = below(staged, rel);
    if (at.stat?.isFile()) fs.rmSync(at.file);
    if (rel.includes("/")) removeIfEmpty(path.dirname(at.file));
  }
  for (const [rel, text] of files) writeBelow(staged, rel, text);
  step("staged");
  if (stat) fs.renameSync(target, old);
  step("moved");
  try {
    fs.renameSync(staged, target);
  } catch (e) {
    if (stat) fs.renameSync(old, target);
    throw e;
  }
  step("placed");
  removeTree(old);
  removeIfEmpty(path.dirname(staged));
}

/** Take a whole folder away in one rename, so no half of it is ever left. */
export function removeFolder(dir, name, { step = () => {} } = {}) {
  const { file: target, stat } = below(dir, name);
  if (!stat?.isDirectory()) return;
  const staging = path.join(path.dirname(target), STAGING);
  stagingRoot(path.dirname(target));
  fs.mkdirSync(staging, { recursive: true });
  const gone = path.join(staging, `${name}.gone`);
  removeTree(gone);
  fs.renameSync(target, gone);
  step("moved");
  removeTree(gone);
  removeIfEmpty(staging);
}
