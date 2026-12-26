// The marker in each installed folder, and the reads that never follow a link below their base. Apart
// from the ledger so that what only reads installs (the wrap-up brief, the MCP server) loads no
// installer code.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const MARKER = ".ad-catalog.json";
export const USER_KEY = "user-scope";
const MARKER_MAX = 8 * 1024;
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

/** -> { file, stat } below `base`, { gone: true }, or {} when a link or a file is in the way. */
export function plain(base, segs) {
  let file;
  try {
    file = fs.realpathSync.native(base);
  } catch {
    return { gone: true };
  }
  let stat = null;
  for (const [i, seg] of segs.entries()) {
    file = path.join(file, seg);
    try {
      stat = fs.lstatSync(file);
    } catch (e) {
      return e.code === "ENOENT" ? { gone: true } : {};
    }
    if (stat.isSymbolicLink() || (i < segs.length - 1 && !stat.isDirectory())) return {};
  }
  return { file, stat };
}

export function bytesOf(file, max) {
  let fd = null;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | O_NOFOLLOW);
    const st = fs.fstatSync(fd);
    return st.isFile() && st.size <= max ? fs.readFileSync(fd) : null;
  } catch {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

export const markerText = (fields) => `${JSON.stringify({ schema: 1, ...fields }, null, 2)}\n`;

/** One hash over an install's files, [{ path, sha256 }], for its marker: it knows an unedited copy where no record is. */
export const filesSha = (files) => crypto.createHash("sha256").update(files.map((f) => `${f.path}\0${f.sha256}\n`).sort().join("")).digest("hex");

/** The marker of an installed folder, or null. */
export function readMarker(folder) {
  const at = plain(folder, [MARKER]);
  const bytes = at.stat?.isFile() ? bytesOf(at.file, MARKER_MAX) : null;
  try {
    const m = JSON.parse(bytes.toString("utf8"));
    return m?.schema === 1 && typeof m.id === "string" ? m : null;
  } catch {
    return null;
  }
}
