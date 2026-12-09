// The files the phase-2 kinds write, resolved the way docs.mjs resolves a doc path: normalised first, then judged by
// where the file really is. Read-only; apply.mjs writes.
//
//   backlog-item    the backlog file the user chose for this project (`config wrapup backlog <path>`): opt-in
//   eval-case       evals/<name>.draft.json, in an evals folder that exists already (data, never code)
//   memory-file     the project's memory file (the same place the digest writes)
//   skill-retire    a skill's folder, and the archive it moves to

import fs from "node:fs";
import path from "node:path";
import { projectMemoryCandidates } from "../memory/project-dir.mjs";
import { checkMemoryFile } from "../memory/memory-file.mjs";
import { refusedPath } from "./kinds.mjs";
import { skillsDir } from "./skills.mjs";
import { inside, realOrResolved, sha256, sub } from "./util.mjs";

const norm = (target) => String(target ?? "").replace(/\\/g, "/").split("/").filter((x) => x !== "." && x !== "");

// backlog -----------------------------------------------------------------------------------

const BACKLOG_EXT = /\.(md|markdown|txt)$/i;

/**
 * May this path be the project's backlog file? A project-relative text file the user chose: not a protected file, not
 * under .claude, no colon (NTFS streams), a real path inside the project, no link, at most 4 folders deep. The file may
 * not exist yet when its folder does.
 * → { ok:true, rel, abs, exists } or { ok:false, why }
 */
export function resolveBacklog(cwd, target) {
  const root = realOrResolved(cwd);
  const given = String(target ?? "").replace(/\\/g, "/");
  const segments = norm(given);
  const rel = segments.join("/");
  if (!rel || rel.length > 200 || /[\0:]/.test(rel) || given.startsWith("/") || /^[A-Za-z]:/.test(rel) || segments.includes("..")) return { ok: false, why: "not a path inside the project" };
  if (refusedPath(rel) || /(^|\/)\.claude(\/|$)/i.test(rel)) return { ok: false, why: "that file is never edited by a proposal (hooks, settings, CI, secrets, agent instruction files)" };
  if (!BACKLOG_EXT.test(rel)) return { ok: false, why: "the backlog is a text file (.md, .markdown, .txt)" };
  if (segments.length > 5) return { ok: false, why: "too deep in the project" };
  const abs = path.join(root, rel);
  if (!inside(root, abs)) return { ok: false, why: "outside the project" };
  const realRel = path.relative(root, realOrResolved(abs)).split(path.sep).join("/");
  if (!realRel || realRel.startsWith("..") || refusedPath(realRel) || /(^|\/)\.claude(\/|$)/i.test(realRel)) return { ok: false, why: "its real location is outside the project or a protected file" };
  let st = null;
  try {
    st = fs.lstatSync(abs);
  } catch {
    // not there yet
  }
  if (st && (st.isSymbolicLink() || !st.isFile())) return { ok: false, why: "not a regular file" };
  if (!st) {
    const dir = path.dirname(abs);
    let ds;
    try {
      ds = fs.lstatSync(dir);
    } catch {
      return { ok: false, why: "its folder doesn't exist" };
    }
    if (ds.isSymbolicLink() || !ds.isDirectory() || !inside(root, realOrResolved(dir)) && realOrResolved(dir) !== root) return { ok: false, why: "its folder is not a plain folder of the project" };
  }
  return { ok: true, rel, abs, exists: Boolean(st) };
}

/** The line a backlog item becomes. */
export const backlogLine = (p) => `- [ ] ${String(p.text).replace(/\s+/g, " ").trim()}${p.session ? ` _(session ${String(p.session).slice(0, 8)})_` : ""}`;

// evals -------------------------------------------------------------------------------------

/** → { ok:true, rel, abs } for evals/<name>.draft.json under an evals folder that exists, a file that doesn't. */
export function resolveEval(cwd, name) {
  const root = realOrResolved(cwd);
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(String(name ?? ""))) return { ok: false, why: "not a case name" };
  const rel = `evals/${name}.draft.json`;
  const dir = path.join(root, "evals");
  let ds;
  try {
    ds = fs.lstatSync(dir);
  } catch {
    return { ok: false, why: "evals/ doesn't exist: a new eval case only goes under an existing evals folder" };
  }
  if (ds.isSymbolicLink() || !ds.isDirectory()) return { ok: false, why: "evals is not a plain folder (a link, or a file)" };
  if (!inside(root, realOrResolved(dir)) || path.relative(root, realOrResolved(dir)).split(path.sep)[0] !== "evals") return { ok: false, why: "evals leads outside the project" };
  const abs = path.join(dir, `${name}.draft.json`);
  if (fs.existsSync(abs)) return { ok: false, why: "that file already exists" };
  return { ok: true, rel, abs };
}

/**
 * The file's text: data, made from the case's own name, input and expected result and nothing else (so the diff the user
 * saw at review is the one the apply recomputes). Never a body the model wrote as a file.
 */
export function evalText(p) {
  return `${JSON.stringify({ draft: true, name: p.target, input: p.input, expected: p.expected, source: { origin: "wrapup" } }, null, 2)}\n`;
}

// memory file -------------------------------------------------------------------------------

/**
 * The project's memory file and where a write to it may go. The same file the digest and the note apply write,
 * judged by the one checked writer (memory/memory-file.mjs): no link in the file or any folder from the project, its data
 * folder or its own Claude folder down to it, and a real place inside one of those (never all of ~/.claude/projects).
 * A candidate that is a link is skipped for the next one. → { ok:true, file, root, real, destination } or { ok:false, why }
 */
export function memoryTarget(cwd, env = process.env) {
  const cands = projectMemoryCandidates(cwd, env);
  let refused = null;
  let file = null;
  for (const c of cands) {
    const g = checkMemoryFile(c, { cwd, env });
    if (!g.ok) {
      refused ??= g.why;
      continue;
    }
    if (fs.existsSync(c)) {
      file = c;
      break;
    }
  }
  file ??= cands[0];
  const g = checkMemoryFile(file, { cwd, env });
  if (!g.ok) return { ok: false, why: refused && !fs.existsSync(file) ? refused : g.why };
  return { ok: true, file, root: path.dirname(file), real: g.real, destination: g.real === path.resolve(file) ? path.resolve(file) : `${path.resolve(file)} (really ${g.real})` };
}

// skills to retire --------------------------------------------------------------------------

const MAX_FILES = 200;
const MAX_BYTES = 2_000_000;

/**
 * A skill folder as it is: every file's path and hash, and one hash of all. A link anywhere in it, more than 200 files or
 * 2 MB, refuse it (a retire moves the whole folder, so it must be a plain tree).
 * → { ok:true, tree, count } or { ok:false, why }
 */
export function skillTree(dir) {
  const files = [];
  let bytes = 0;
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      const abs = path.join(d, e.name);
      if (e.isSymbolicLink()) throw new Error(`${r} is a link`);
      if (e.isDirectory()) walk(abs, r);
      else if (e.isFile()) {
        const buf = fs.readFileSync(abs);
        bytes += buf.length;
        if (files.length >= MAX_FILES || bytes > MAX_BYTES) throw new Error("the folder is too large to move");
        files.push(`${r}:${sha256(buf.toString("latin1"))}`);
      } else throw new Error(`${r} is not a plain file`);
    }
  };
  try {
    walk(dir, "");
  } catch (e) {
    return { ok: false, why: e.message };
  }
  return { ok: true, tree: sha256(files.join("\n")), count: files.length };
}

/** Where a retired skill goes: this project's archive, under the ad root's protected memory folder. */
export const archiveRoot = (cwd) => sub(cwd, "archive");

/**
 * The skill folder to retire. → { ok:true, name, scope, dir, tree, count } or { ok:false, why }.
 * A real folder directly under the skills folder of its scope, no link (itself or inside), a name that isn't this product's.
 */
export function resolveRetire(cwd, name, scope, env = process.env) {
  const base = skillsDir(scope, cwd, env);
  const dir = path.join(base, name);
  let st;
  try {
    st = fs.lstatSync(dir);
  } catch {
    return { ok: false, why: "the skill is gone" };
  }
  if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, why: "that skill is a link or not a folder: it is left alone" };
  if (!inside(realOrResolved(base), realOrResolved(dir)) || (scope === "project" && !inside(realOrResolved(cwd), realOrResolved(base)))) return { ok: false, why: "that skill's folder leads outside its skills folder" };
  const t = skillTree(dir);
  if (!t.ok) return { ok: false, why: `that skill can't be moved as one folder (${t.why})` };
  return { ok: true, name, scope, dir, tree: t.tree, count: t.count };
}

/** What the review shows for a retire: the move, in diff form. */
export const retireDiff = (r) => ({ text: `--- a/${r.name}/ (${r.scope} skill, ${r.count} file${r.count === 1 ? "" : "s"})\n+++ /dev/null\n@@ moved to an archive, restorable with review undo @@\n`, lines: 1, tooLarge: false });
