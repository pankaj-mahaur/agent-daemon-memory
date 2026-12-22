// Docs for the loop: which documentation files a change may have made stale (the brief's
// "docs candidates", found by grep, deterministically), and which paths a doc proposal may
// name (apply refuses everything else; 13 §7.4: the project root, real path, no symlink
// escape, existing docs folders only for a new file).

import fs from "node:fs";
import path from "node:path";
import { DOC_EXT, DOC_FOLDERS, ROOT_DOCS, refusedPath } from "./kinds.mjs";
import { hooksOf } from "../packs/registry.mjs";
import { realOrResolved, inside } from "./util.mjs";

const SKIP = new Set(["node_modules", ".git", ".agent-daemon", ".claude", "dist", "build", "vendor"]);
const MAX_DOC_BYTES = 200_000;

/** Documentation files of the project, project-relative with "/": root docs and everything under docs/. */
export function listDocs(cwd, { max = 300 } = {}) {
  const root = path.resolve(cwd);
  const out = [];
  try {
    for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isFile() && ROOT_DOCS.test(e.name)) out.push(e.name);
  } catch {
    return out;
  }
  const walk = (rel, depth) => {
    if (out.length >= max || depth > 4) return;
    let entries = [];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (SKIP.has(e.name) || e.isSymbolicLink()) continue;
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r, depth + 1);
      else if (e.isFile() && DOC_EXT.test(e.name) && out.length < max) out.push(r);
    }
  };
  for (const f of DOC_FOLDERS) walk(f, 0);
  return out;
}

const readDoc = (root, rel) => {
  try {
    const abs = path.join(root, rel);
    const st = fs.statSync(abs);
    return st.isFile() && st.size <= MAX_DOC_BYTES ? fs.readFileSync(abs, "utf8") : "";
  } catch {
    return "";
  }
};

/**
 * Docs that mention a changed file (its path or its base name), by grep.
 * @returns {{file:string, mentions:string[]}[]}  at most `max`, the best first
 */
export function docCandidates(cwd, changedFiles, { max = 8 } = {}) {
  const root = path.resolve(cwd);
  const names = changedFiles
    .map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => !DOC_EXT.test(f))
    .map((f) => ({ f, base: path.posix.basename(f), stem: path.posix.basename(f).replace(/\.[^.]+$/, "") }))
    .filter((n) => n.stem.length >= 4);
  if (!names.length) return [];
  const rows = [];
  for (const doc of listDocs(cwd)) {
    const text = readDoc(root, doc);
    if (!text) continue;
    const hits = [];
    for (const n of names) if (text.includes(n.f) || text.includes(n.base) || new RegExp(`\\b${n.stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)) hits.push(n.f);
    if (hits.length) rows.push({ file: doc, mentions: [...new Set(hits)].slice(0, 6) });
  }
  return rows.sort((a, b) => b.mentions.length - a.mentions.length || (a.file < b.file ? -1 : 1)).slice(0, max);
}

const heading = (text) => /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? "";
const slug = (s) => String(s).toLowerCase().replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]+/g, " ").trim();

/** An existing doc a new one would repeat: the same name, or the same first heading as the title. → rel path or null. */
export function matchingDoc(cwd, target, title) {
  const root = path.resolve(cwd);
  const wantName = slug(path.posix.basename(String(target)));
  const wantTitle = slug(title);
  for (const doc of listDocs(cwd)) {
    if (slug(path.posix.basename(doc)) === wantName && wantName) return doc;
    if (wantTitle && slug(heading(readDoc(root, doc))) === wantTitle) return doc;
  }
  return null;
}

/**
 * May a proposal name this path? → { ok:true, rel, abs } or { ok:false, why }.
 * create: the file must not exist and its folder must sit under an existing docs folder.
 */
export function resolveDocTarget(cwd, target, { create = false } = {}) {
  const root = realOrResolved(cwd);
  // The target is normalised fully first (separators, "." segments anywhere, doubled slashes); a ".." or an absolute
  // path is refused. The normalised path is what is checked, excluded and stored: `docs/./internal/x.md` is `docs/internal/x.md`.
  const given = String(target ?? "").replace(/\\/g, "/");
  const segments = given.split("/").filter((x) => x !== "." && x !== "");
  const rel = segments.join("/");
  // A colon is never part of a doc path here: on NTFS `name:stream` writes an alternate data stream.
  if (!rel || rel.length > 200 || /[\0:]/.test(rel) || given.startsWith("/") || /^[A-Za-z]:/.test(rel) || segments.includes("..")) return { ok: false, why: "not a path inside the project" };
  if (refusedPath(rel)) return { ok: false, why: "that file is never edited by a proposal (hooks, settings, CI, secrets, agent instruction files)" };
  if (!DOC_EXT.test(rel)) return { ok: false, why: "not a documentation file (.md, .mdx, .txt, .rst)" };
  const segs = rel.split("/");
  const rootDoc = segs.length === 1 && ROOT_DOCS.test(segs[0]);
  const underDocs = segs.length > 1 && DOC_FOLDERS.includes(segs[0]);
  if (!rootDoc && !underDocs) return { ok: false, why: "docs are the root README and CHANGELOG-style files and files under docs/" };
  if (create && rootDoc) return { ok: false, why: "a new doc goes under an existing docs folder" };
  const abs = path.join(root, rel);
  if (!inside(root, abs)) return { ok: false, why: "outside the project" };
  // Where the file really is (symlinks resolved) must be a doc too: a `docs` link to .claude/commands is not docs.
  const realRel = path.relative(root, realOrResolved(abs)).split(path.sep).join("/");
  const rsegs = realRel.split("/");
  if (!realRel || realRel.startsWith("..") || refusedPath(realRel)) return { ok: false, why: "its real location is outside the docs or a protected file" };
  const realRootDoc = rsegs.length === 1 && ROOT_DOCS.test(rsegs[0]);
  const realUnderDocs = rsegs.length > 1 && DOC_FOLDERS.includes(rsegs[0].toLowerCase());
  if (!realRootDoc && !realUnderDocs) return { ok: false, why: "its real location isn't a docs folder (a link leads elsewhere)" };
  if (create) {
    if (!fs.existsSync(path.join(root, segs[0])) || !fs.statSync(path.join(root, segs[0])).isDirectory()) return { ok: false, why: `${segs[0]}/ doesn't exist: a new doc only goes under an existing docs folder` };
    if (fs.existsSync(abs)) return { ok: false, why: "that file already exists" };
    if (segs.length > 4) return { ok: false, why: "too deep under the docs folder" };
    // The deepest existing ancestor must stay inside the project (no symlink out).
    let anc = path.dirname(abs);
    while (!fs.existsSync(anc) && anc !== root) anc = path.dirname(anc);
    if (!inside(root, realOrResolved(anc)) && realOrResolved(anc) !== root) return { ok: false, why: "a folder on that path leaves the project" };
    return { ok: true, rel, abs };
  }
  let st;
  try {
    st = fs.lstatSync(abs);
  } catch {
    return { ok: false, why: "that file doesn't exist" };
  }
  if (st.isSymbolicLink() || !st.isFile()) return { ok: false, why: "not a regular file" };
  if (!inside(root, realOrResolved(abs))) return { ok: false, why: "outside the project" };
  return { ok: true, rel, abs };
}

/** The `##` headings of a document; one inside a code fence is not a heading. */
function sectionHeadings(text) {
  const out = [];
  let fence = null;
  for (const line of String(text).split(/\r?\n/)) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) fence = null;
    else if (!fence) {
      const h = /^##[ \t]+(.*?)[ \t#]*$/.exec(line);
      if (h) out.push(h[1]);
    }
  }
  return out;
}

/** A template heading as a test of a document's: a `{slot}` or `<slot>` in it stands for any words. */
const headingLike = (wanted) => new RegExp(`^${wanted.split(/\{[^}]*\}|<[^>]*>/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`, "i");

/**
 * A new doc that names a template keeps every `##` heading of it (nothing is filled in or rendered).
 * → { ok:true }, { ok:false, why }, or null when no pack has templates to ask.
 */
export function checkTemplate(body, id, { env = process.env } = {}) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return { ok: false, why: "that is not a template id (lower-case letters, digits, hyphens)" };
  for (const ask of hooksOf("templateOf")) {
    const t = ask(id, { env });
    if (!t) continue;
    if (!t.ok) return { ok: false, why: t.why };
    const have = sectionHeadings(body);
    const missing = sectionHeadings(t.body).filter((w) => !have.some((h) => headingLike(w).test(h)));
    return missing.length ? { ok: false, why: `the document lacks headings of template ${id}: ${missing.map((w) => `## ${w}`).join(", ")}`.slice(0, 200) } : { ok: true };
  }
  return null;
}
