// Git facts for the packs (plugin-packs-2, 3.4): small read-only questions about a repository, answered through
// verify/git-safe.mjs only, so nothing a repo controls (a clean or smudge filter, a textconv driver, an external diff,
// a hook, an attributes file) can run. There is no direct child_process in this file or anywhere under src/packs
// (test/packs-git-safe.test.mjs).
//
//   numstat(dir, {from, to})      [{path, added, deleted, binary}] or null          git diff --numstat
//   nameStatus(dir, {from, to})   [{status, path, from?, score?}] or null           git diff --name-status -M
//   commonDir(dir)                the absolute, resolved git common dir, or null    one per repo, shared by its worktrees
//   isAncestor(dir, a, b)         true | false | null (a commit that is not here)   git merge-base --is-ancestor
//   dirtyHash(dir)                the working tree's fingerprint, or null           the tree verify records (treeOf)
//
// `from` defaults to HEAD and `to` to the working tree, so a bare call is "what is changed now". A call never throws:
// a git failure, a folder that is not a repository, a ref that is not here or an expired deadline all give null.
//
// Every call takes a time budget in its last argument: `deadline` (ms since the epoch, as `ctx.deadline` of a Stop run is),
// or `remainingMs` (counted from the call), and optionally `timeoutMs` (a cap per git call, default 5000) and `env`.
// A budget under 25 ms spawns nothing. git-safe may read the repository's config once before the call itself (to switch
// filters off); each of those two steps takes what is left, so a call can run up to about twice the budget in the worst case.

import fs from "node:fs";
import path from "node:path";
import { diffArgs, safeGit } from "../verify/git-safe.mjs";
import { treeOf } from "../verify/fingerprint.mjs";

const MIN_MS = 25;
const DEFAULT_CAP_MS = 5000;
const MAX_OUTPUT = 8 * 1024 * 1024;
export const MAX_FILES = 5000;

/** The budget in ms for one call, or 0 when nothing (or too little) is left. */
function budgetMs(o = {}) {
  const cap = Number.isFinite(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : DEFAULT_CAP_MS;
  const deadline = Number.isFinite(o.deadline) ? o.deadline : Number.isFinite(o.remainingMs) ? Date.now() + o.remainingMs : Infinity;
  const left = Math.min(cap, deadline - Date.now());
  return left >= MIN_MS ? Math.floor(left) : 0;
}

/** A ref or sha safe to hand to git as a revision: no leading dash, no control character, a sane length. */
const safeRev = (x) => typeof x === "string" && x.length > 0 && x.length <= 200 && !x.startsWith("-") && !/[\0\r\n]/.test(x);
const isDir = (d) => typeof d === "string" && d.length > 0 && !d.includes("\0");

/** Run git in `dir` with the budget; → stdout, or null on any failure. */
function git(dir, args, o) {
  const ms = budgetMs(o);
  if (!ms || !isDir(dir)) return null;
  try {
    return safeGit(dir, o?.env ?? process.env)(args, { timeout: ms, maxBuffer: MAX_OUTPUT });
  } catch {
    return null;
  }
}

/** The revision arguments of a diff: `from` (HEAD by default), and `to` when given (the working tree when not). */
function revs(o = {}) {
  const from = o.from ?? "HEAD";
  const to = o.to ?? null;
  if (!safeRev(from) || (to !== null && !safeRev(to))) return null;
  return to === null ? [from] : [from, to];
}

/**
 * Line counts per changed file, tracked files only (an untracked file is in dirtyHash, not here). Renames are not followed:
 * a moved file is one deletion and one addition, so its counts are plain. A binary file has null counts and `binary: true`.
 * More than MAX_FILES files is null (too big to be a useful fact).
 */
export function numstat(dir, o = {}) {
  const r = revs(o);
  if (!r) return null;
  const out = git(dir, ["diff", "--numstat", "-z", "--no-renames", ...diffArgs, ...r, "--"], o);
  if (out === null) return null;
  const files = [];
  for (const rec of out.split("\0")) {
    if (!rec) continue;
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(rec);
    if (!m) return null;
    const binary = m[1] === "-";
    files.push({ path: m[3], added: binary ? null : Number(m[1]), deleted: binary ? null : Number(m[2]), binary });
    if (files.length > MAX_FILES) return null;
  }
  return files;
}

/**
 * The files that changed and how: status A (added), M (modified), D (deleted), T (type changed), U (unmerged), and R or C with
 * `from` (the old path) and `score` (the similarity, 0-100) for a rename or copy. Rename detection is on (`-M`), so a file
 * that moved is one R row, found by content and not by name. For a rename `path` is the new path.
 */
export function nameStatus(dir, o = {}) {
  const r = revs(o);
  if (!r) return null;
  const out = git(dir, ["diff", "--name-status", "-M", "-z", ...diffArgs, ...r, "--"], o);
  if (out === null) return null;
  const t = out.split("\0");
  if (t.at(-1) === "") t.pop();
  const rows = [];
  for (let i = 0; i < t.length; ) {
    const m = /^([A-Z])(\d{0,3})$/.exec(t[i] ?? "");
    if (!m) return null;
    if (m[1] === "R" || m[1] === "C") {
      if (t[i + 1] === undefined || t[i + 2] === undefined) return null;
      rows.push({ status: m[1], score: Number(m[2] || 0), from: t[i + 1], path: t[i + 2] });
      i += 3;
    } else {
      if (t[i + 1] === undefined) return null;
      rows.push({ status: m[1], path: t[i + 1] });
      i += 2;
    }
    if (rows.length > MAX_FILES) return null;
  }
  return rows;
}

/**
 * The repository's common git dir as an absolute, resolved path: the same for the main checkout and every linked worktree, so
 * it identifies the repository. null when `dir` is not in one.
 */
export function commonDir(dir, o = {}) {
  const out = git(dir, ["rev-parse", "--git-common-dir"], o);
  const line = out?.trim();
  if (!line) return null;
  try {
    return fs.realpathSync(path.resolve(dir, line));
  } catch {
    return null;
  }
}

/**
 * Is commit `a` an ancestor of `b` (or the same commit)? true or false; null when git cannot say: a commit that is not in this
 * repository (a shallow clone, a gc'd or never-fetched object, a branch that is gone), a bad ref, or no time left.
 */
export function isAncestor(dir, a, b, o = {}) {
  if (!safeRev(a) || !safeRev(b)) return null;
  const ms = budgetMs(o);
  if (!ms || !isDir(dir)) return null;
  try {
    safeGit(dir, o.env ?? process.env)(["merge-base", "--is-ancestor", "--end-of-options", a, b], { timeout: ms, maxBuffer: 1024 });
    return true;
  } catch (e) {
    return e?.status === 1 ? false : null;
  }
}

/**
 * A fingerprint of the working tree as it is now (tracked and untracked files, ignored ones left out), the same value verify
 * records as its tree hash, so the two compare. A clean tree gives HEAD's tree. It changes when any file's content does; a
 * path list would not. null when git fails or there is no time left.
 */
export function dirtyHash(dir, o = {}) {
  const ms = budgetMs(o);
  if (!ms || !isDir(dir)) return null;
  try {
    return treeOf(dir, { env: o.env ?? process.env, timeoutMs: ms, deadline: Number.isFinite(o.deadline) ? o.deadline : Number.isFinite(o.remainingMs) ? Date.now() + o.remainingMs : Infinity });
  } catch {
    return null;
  }
}
