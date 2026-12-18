// The repo's HEAD, read from the files and never through git (the plan gate's tool.before row has a tight latency budget; a git process
// costs 50-80 ms on Windows). The gate binds its per-session state to this: when HEAD moves to a different base, the state starts over.
//   headBase(cwd, { env })      -> { key, id, ref, gitDir } | null    key = "<commit id>" or "<commit id> <ref>"
//   commitsOnlySince(gitDir, id) -> true when HEAD's reflog shows nothing but plain commits after `id` (the work went on, on the same base)
// Reuses plainGitDir (verify/git-safe.mjs): a plain `.git` folder only. A linked worktree, a bare repo, an unreadable HEAD, an unborn branch
// or no repo at all gives null, and the gate then keeps today's behaviour (no binding).

import fs from "node:fs";
import path from "node:path";

const ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const REF = /^refs\/[^\0\s]+$/;
const LOG_TAIL_BYTES = 64 * 1024;
const COMMIT_MSG = /^commit(?: \((?:initial|amend)\))?:/;

const readSmall = (file, max = 64 * 1024) => {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > max) return null;
  return fs.readFileSync(file, "utf8");
};

/** The commit id a ref points at: its loose file, else packed-refs. null when neither says. */
function resolveRef(gitDir, ref) {
  if (!REF.test(ref) || ref.split("/").includes("..")) return null;
  try {
    const t = readSmall(path.join(gitDir, ...ref.split("/")))?.trim();
    if (t && ID.test(t)) return t;
  } catch {
    // no loose file: packed-refs
  }
  try {
    const packed = readSmall(path.join(gitDir, "packed-refs"), 8 * 1024 * 1024);
    for (const line of (packed ?? "").split("\n")) {
      const m = /^([0-9a-f]{40}(?:[0-9a-f]{24})?) (\S+)$/.exec(line);
      if (m && m[2] === ref) return m[1];
    }
  } catch {
    // none
  }
  return null;
}

export async function headBase(cwd, { env = process.env } = {}) {
  try {
    const { plainGitDir } = await import("../../verify/git-safe.mjs");
    const found = plainGitDir(cwd, { env });
    if (!found) return null;
    const head = readSmall(path.join(found.gitDir, "HEAD"), 4096)?.trim();
    if (!head) return null;
    const m = /^ref:\s*(\S+)$/.exec(head);
    const ref = m ? m[1] : null;
    const id = ref ? resolveRef(found.gitDir, ref) : ID.test(head) ? head : null;
    if (!id) return null;
    return { key: ref ? `${id} ${ref}` : id, id, ref, gitDir: found.gitDir };
  } catch {
    return null;
  }
}

/** Did HEAD get from `id` to where it is by plain commits only (commit, initial, amend)? false when the reflog can't say. */
export function commitsOnlySince(gitDir, id) {
  try {
    const file = path.join(gitDir, "logs", "HEAD");
    const size = fs.statSync(file).size;
    const len = Math.min(size, LOG_TAIL_BYTES);
    const fd = fs.openSync(file, "r");
    let text;
    try {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      text = buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
    const lines = text.split("\n").filter(Boolean);
    if (len < size) lines.shift(); // (the first line of a tail read may be cut)
    const rows = lines.map((l) => {
      const m = /^([0-9a-f]{40,64}) ([0-9a-f]{40,64}) [^\t]*\t(.*)$/.exec(l);
      return m ? { old: m[1], next: m[2], msg: m[3] } : null;
    });
    if (rows.includes(null)) return false;
    // the moves after `id`: from the last row that left it (or, if none did, after the last row that arrived at it)
    let from = -1;
    for (let i = rows.length - 1; i >= 0 && from < 0; i--) if (rows[i].old === id) from = i;
    for (let i = rows.length - 1; i >= 0 && from < 0; i--) if (rows[i].next === id) from = i + 1;
    if (from < 0 || from >= rows.length) return false;
    return rows.slice(from).every((r) => COMMIT_MSG.test(r.msg));
  } catch {
    return false;
  }
}
