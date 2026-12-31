// plan lint (plugin-packs-2 plan, 4.1): deterministic checks on a plan's structure, run on submit and amend and by `plan_get` check.
// It looks at the plan and at which paths exist in the project folder; it reads no file's contents and runs nothing.
//
// A finding names a file by its number in the plan's list ("file 2"), never by its path: the path is the agent's text, and a lint line is
// plugin text shown outside the untrusted block (the paths are in the block, one field each: file_2).
//   error  the plan has no files, no acceptance criteria, a path outside the project, or a new file named by a glob
//   warn   an `edit` path that does not exist, a `new` path whose folder does not exist (or that already exists when it enters the plan), a path listed twice
//
// Errors are rules of the record (a submit with one is refused: the engine refuses an empty file list or no acceptance, so the
// plan always says something). Warnings are facts about the tree that the plan may be about to change: they are shown and stop nothing.

import fs from "node:fs";
import path from "node:path";

const isInside = (root, p) => {
  const r = path.relative(root, p);
  return r !== "" && !r.startsWith("..") && !path.isAbsolute(r);
};
const exists = (p) => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};
const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** A repo-relative path as written: no drive, no leading slash, no `..` segment, no backslash tricks. */
export function pathProblem(p) {
  if (/^([A-Za-z]:|[\\/])/.test(p) || p.startsWith("~")) return "is absolute (use a path relative to the project)";
  if (p.split(/[\\/]+/).some((s) => s === "..")) return "leaves the project (..)";
  return null;
}

/**
 * @param {object} plan  the record's fields (files, acceptance)
 * @param {{ cwd?: string|null, planned?: {path?: string, mode: string}[]|null }} [o]  cwd: the project folder; without it the path checks
 *   are skipped. planned: the files the plan listed when it was last written. One of those marked `new` may be there by now, because the
 *   work has started: only a file that is new to the plan is warned about.
 * @returns {{ ok: boolean, findings: {level: "error"|"warn", rule: string, text: string}[] }}
 */
export function lintPlan(plan, { cwd = null, planned = null } = {}) {
  const findings = [];
  const add = (level, rule, text) => findings.push({ level, rule, text });
  const files = Array.isArray(plan?.files) ? plan.files : [];
  if (!files.length) add("error", "files-empty", "the file list is empty: name every file the plan creates or edits");
  if (!Array.isArray(plan?.acceptance) || !plan.acceptance.length) add("error", "acceptance-missing", "no acceptance criteria: say how the user will know it is done");
  const root = cwd ? path.resolve(cwd) : null;
  const seen = new Set();
  const made = new Set((planned ?? []).filter((f) => f?.mode === "new").map((f) => f.path));
  files.forEach((f, i) => {
    const name = f.path ?? f.glob;
    if (!name) return;
    const at = `file ${i + 1}`;
    const bad = pathProblem(name);
    if (bad) {
      add("error", "path-outside", `${at} ${bad}`);
      return;
    }
    if (seen.has(`${f.mode} ${name}`)) add("warn", "path-twice", `${at} is listed twice`);
    seen.add(`${f.mode} ${name}`);
    if (f.glob) {
      if (f.mode === "new") add("error", "new-glob", `${at}: a new file needs its own path, not a pattern`);
      return;
    }
    if (!root) return;
    const abs = path.resolve(root, name);
    if (!isInside(root, abs)) {
      add("error", "path-outside", `${at} leaves the project`);
      return;
    }
    if (f.mode === "edit" && !exists(abs)) add("warn", "edit-missing", `${at}: marked edit but it does not exist yet`);
    if (f.mode === "new") {
      if (exists(abs)) made.has(name) || add("warn", "new-exists", `${at}: marked new but it already exists`);
      else if (!isDir(path.dirname(abs))) add("warn", "new-parent-missing", `${at}: its folder does not exist yet`);
    }
  });
  return { ok: !findings.some((x) => x.level === "error"), findings };
}

/** The findings as short lines for a tool answer. */
export const lintLines = (r) => r.findings.map((f) => `lint ${f.level}: ${f.text}`);
