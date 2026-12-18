// Reading the map doc from the project folder, safely (plugin-packs-2 plan 4.3, 5.5). The doc is repo text: another person's checkout can put
// anything at docs/architecture.md, including a link to a file elsewhere on this machine. So the folder and the file must be real (no link),
// the real location must stay inside the project, and the size is capped before a byte is read. Nothing is written here.
//
//   readMapDoc(cwd, rel?)  → { ok: true, rel, text, sha, bytes } | { ok: false, reason }   reason: "absent" | "link" | "not-a-file" | "oversize" | "outside" | "unreadable"
//   findAdoptable(cwd)     → the existing architecture doc a map can be made from, or null: { rel, text? }
//
// The sha is over the text with line endings as \n, so a checkout that changes them (autocrlf) is not a "hand edit".

import fs from "node:fs";
import path from "node:path";
import { MAP_DOC, docSha } from "./sections.mjs";

/** A read cap well above the doc cap (8,000 characters): a larger file is refused as a map without reading it. */
export const READ_CAP_BYTES = 64 * 1024;
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

const inside = (base, p) => p === base || p.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

export function readMapDoc(cwd, rel = MAP_DOC) {
  try {
    const root = fs.realpathSync.native(path.resolve(cwd));
    const segs = rel.split("/");
    let cur = root;
    for (const seg of segs.slice(0, -1)) {
      cur = path.join(cur, seg);
      const st = fs.lstatSync(cur);
      if (st.isSymbolicLink()) return { ok: false, reason: "link" };
      if (!st.isDirectory()) return { ok: false, reason: "not-a-file" };
    }
    const file = path.join(cur, segs.at(-1));
    const lst = fs.lstatSync(file);
    if (lst.isSymbolicLink()) return { ok: false, reason: "link" };
    if (!lst.isFile()) return { ok: false, reason: "not-a-file" };
    if (!inside(root, fs.realpathSync.native(file))) return { ok: false, reason: "outside" };
    const fd = fs.openSync(file, fs.constants.O_RDONLY | O_NOFOLLOW);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile()) return { ok: false, reason: "not-a-file" };
      if (st.size > READ_CAP_BYTES) return { ok: false, reason: "oversize" };
      const buf = Buffer.alloc(st.size);
      let got = 0;
      while (got < st.size) {
        const n = fs.readSync(fd, buf, got, st.size - got, got);
        if (n <= 0) break;
        got += n;
      }
      const text = buf.subarray(0, got).toString("utf8").replace(/\r\n?/g, "\n");
      return { ok: true, rel, text, sha: docSha(text), bytes: got };
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    return { ok: false, reason: e?.code === "ENOENT" || e?.code === "ENOTDIR" ? "absent" : e?.code === "ELOOP" ? "link" : "unreadable" };
  }
}

/** The architecture docs a map can be made from, in the order they are offered. docs/architecture.md is the map's own place. */
export const ADOPT_CANDIDATES = Object.freeze(["docs/architecture.md", "ARCHITECTURE.md"]);

/** The first architecture doc that exists and is readable (a plain file under the project): { rel, text } or null. */
export function findAdoptable(cwd) {
  for (const rel of ADOPT_CANDIDATES) {
    const r = readMapDoc(cwd, rel);
    if (r.ok) return { rel, text: r.text, sha: r.sha };
  }
  return null;
}
