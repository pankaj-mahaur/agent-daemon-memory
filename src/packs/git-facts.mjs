// Git facts for the packs (plugin-packs-2, 3.4): small read-only questions about a repository, answered through
// verify/git-safe.mjs only, so nothing a repo controls (a clean or smudge filter, a textconv driver, an external diff,
// a hook, an attributes file) can run. There is no direct child_process in this file or anywhere under src/packs
// (test/packs-git-safe.test.mjs).
//
//   numstat(dir, {from, to})      [{path, added, deleted, binary}] or null          git diff --numstat
//   nameStatus(dir, {from, to})   [{status, path, from?, score?}] or null           git diff --name-status -M
//   commonDir(dir)                the absolute, resolved git common dir, or null    one per repo, shared by its worktrees
//   isAncestor(dir, a, b)         true | false | null (a commit that is not here)   git merge-base --is-ancestor
//   dirtyHash(dir)                the tree verify records, or null                  WRITES (see below): not for hooks
//   quickHash(dir)                a read-only fingerprint of the tree, or null      for hooks and Stop: writes nothing
//
// git-safe ignores the system git config on purpose (it can name filters), so a Windows machine whose system config sets
// core.autocrlf=true sees CRLF checkouts as modified here, though plain git does not. That is the same view verify has.
//
// `from` defaults to HEAD and `to` to the working tree, so a bare call is "what is changed now". A call never throws:
// a git failure, a folder that is not a repository, a ref that is not here or an expired deadline all give null.
//
// Every call takes a time budget in its last argument: `deadline` (ms since the epoch, as `ctx.deadline` of a Stop run is),
// or `remainingMs` (counted from the call), and optionally `timeoutMs` (a cap per git call, default 5000) and `env`. With
// neither `deadline` nor `remainingMs` only that 5 s cap applies: a hook or Stop caller MUST pass one of them, a missing
// deadline is not an error here. A budget under 25 ms spawns nothing. git-safe may read the repository's config once before the call itself (to switch
// filters off); each of those two steps takes what is left, so a call can run up to about twice the budget in the worst case.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { diffArgs, plainGitDir, safeGit, safeGitAsync } from "../verify/git-safe.mjs";
import { treeOf } from "../verify/fingerprint.mjs";

const MIN_MS = 25;
const DEFAULT_CAP_MS = 5000;
const MAX_OUTPUT = 8 * 1024 * 1024;
export const MAX_FILES = 5000;

/** The budget in ms for one call, or 0 when nothing (or too little) is left. */
function budgetMs(o) {
  o ??= {};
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
  o ??= {};
  const ms = budgetMs(o);
  if (!ms || !isDir(dir)) return null;
  try {
    return safeGit(dir, o.env ?? process.env)(args, { timeout: ms, maxBuffer: MAX_OUTPUT });
  } catch {
    return null;
  }
}

/** The revision arguments of a diff: `from` (HEAD by default), and `to` when given (the working tree when not). */
function revs(o) {
  o ??= {};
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
export function numstat(dir, o) {
  o ??= {};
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
export function nameStatus(dir, o) {
  o ??= {};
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
 * it identifies the repository. Spelled by the operating system (`fs.realpathSync.native`). null when `dir` is not in one.
 */
export function commonDir(dir, o) {
  o ??= {};
  const out = git(dir, ["rev-parse", "--git-common-dir"], o);
  const line = out?.trim();
  if (!line) return null;
  try {
    // The native real path: one spelling for one folder (on Windows git prints the long name and a temp folder is often reached by
    // its 8.3 short name; the native call resolves both to the same string).
    return fs.realpathSync.native(path.resolve(dir, line));
  } catch {
    return null;
  }
}

/**
 * Is commit `a` an ancestor of `b` (or the same commit)? true or false; null when git cannot say: a commit that is not in this
 * repository (a shallow clone, a gc'd or never-fetched object, a branch that is gone), a bad ref, or no time left.
 */
export function isAncestor(dir, a, b, o) {
  o ??= {};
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
 * The tree verify records as its tree hash (`treeOf`), so the two compare: tracked and untracked files, ignored ones left out, a
 * clean tree gives HEAD's tree. It changes when any file's content does.
 *
 * It WRITES. `treeOf` makes a temporary index under the ad root's verify folder, runs `git add -A` on it (which stores every changed
 * and untracked file's content as a loose object in the repository's object store) and, for symlinks, `hash-object -w`. The user's
 * own index and files are untouched, but the object store grows. Use it where that is wanted and the time is there (a typed
 * command, a brief, the review); a hook or the Stop path uses `quickHash`. It respects the budget: the deadline is passed to
 * every git call of `treeOf`. null when git fails or there is no time left.
 */
export function dirtyHash(dir, o) {
  o ??= {};
  const ms = budgetMs(o);
  if (!ms || !isDir(dir)) return null;
  try {
    return treeOf(dir, { env: o.env ?? process.env, timeoutMs: ms, deadline: Number.isFinite(o.deadline) ? o.deadline : Number.isFinite(o.remainingMs) ? Date.now() + o.remainingMs : Infinity });
  } catch {
    return null;
  }
}

const MAX_STAT_FILES = 2000;

/**
 * A read-only fingerprint of the working tree for hooks and Stop: HEAD, the index entries, and the size and modification time of
 * every file git sees as modified or untracked (ignored files left out). It writes nothing (no index, no object), runs three git
 * calls on the shared budget, and never reads file contents itself. It is not `treeOf`: it cannot be compared with a recorded tree
 * hash, only with another `quickHash` of the same repository, and a touched file whose content did not change reads as changed
 * (a difference means "may have changed", never "passed"). null when git fails, there is no time, or more than 2,000 files
 * differ from the index.
 */
export function quickHash(dir, o) {
  o ??= {};
  const head = git(dir, ["rev-parse", "--verify", "-q", "HEAD"], o);
  const staged = git(dir, ["ls-files", "-s", "-z"], o);
  const loose = git(dir, ["ls-files", "-m", "-o", "--exclude-standard", "-z"], o);
  if (head === null || staged === null || loose === null) return null;
  const paths = [...new Set(loose.split("\0").filter(Boolean))].sort();
  if (paths.length > MAX_STAT_FILES) return null;
  let top;
  try {
    top = fs.realpathSync(dir);
  } catch {
    return null;
  }
  const h = createHash("sha256");
  h.update(`head\0${head.trim()}\0`);
  h.update(`index\0${staged}\0`);
  for (const rel of paths) {
    let st = null;
    try {
      st = fs.lstatSync(path.join(top, rel));
    } catch {
      // deleted since the listing: part of the fingerprint as "gone"
    }
    h.update(`${rel}\0${st ? `${st.size}:${Math.trunc(st.mtimeMs)}:${st.mode}` : "gone"}\0`);
  }
  return h.digest("hex");
}

// ---- Small reads for the handoff pack (H1): the facts a draft records and the drift check compares ----------------------------

/** The commit HEAD points at (40 or 64 hex), or null (no commit yet, not a repository, no time). */
export function head(dir, o) {
  const out = git(dir, ["rev-parse", "--verify", "-q", "HEAD"], o)?.trim();
  return out && /^[0-9a-f]{40,64}$/.test(out) ? out : null;
}

/** The branch HEAD is on, or null (detached, no commit yet, not a repository). */
export function branch(dir, o) {
  const out = git(dir, ["symbolic-ref", "--short", "-q", "HEAD"], o)?.trim();
  return out && !/[\0\r\n]/.test(out) ? out : null;
}

/** branch(), but undefined when git had no time to answer: a caller that keys on the branch must not read that as detached. */
export function branchInTime(dir, o) {
  const ms = budgetMs(o ?? {});
  if (!ms) return undefined;
  if (!isDir(dir)) return null;
  try {
    const out = String(safeGit(dir, (o ?? {}).env ?? process.env)(["symbolic-ref", "--short", "-q", "HEAD"], { timeout: ms, maxBuffer: 64 * 1024 })).trim();
    return out && !/[\0\r\n]/.test(out) ? out : null;
  } catch (e) {
    return e?.code === "ETIMEDOUT" || e?.signal ? undefined : null;
  }
}

/** Does a local branch of this name exist? true | false | null (git cannot say). */
export function branchExists(dir, name, o) {
  if (!safeRev(name)) return null;
  const ms = budgetMs(o ?? {});
  if (!ms || !isDir(dir)) return null;
  try {
    safeGit(dir, (o ?? {}).env ?? process.env)(["show-ref", "--verify", "--quiet", `refs/heads/${name}`], { timeout: ms, maxBuffer: 1024 });
    return true;
  } catch (e) {
    return e?.status === 1 ? false : null;
  }
}

/** The working tree's top folder as the operating system spells it (one string per worktree), or null. */
export function worktree(dir, o) {
  const out = git(dir, ["rev-parse", "--show-toplevel"], o)?.trim();
  if (!out) return null;
  try {
    return fs.realpathSync.native(path.resolve(dir, out));
  } catch {
    return null;
  }
}

/** How many commits `to` has that `from` has not (`from..to`); null when git cannot say. */
export function commitsBetween(dir, from, to, o) {
  if (!safeRev(from) || !safeRev(to)) return null;
  const out = git(dir, ["rev-list", "--count", "--end-of-options", `${from}..${to}`], o)?.trim();
  return out && /^\d{1,9}$/.test(out) ? Number(out) : null;
}

/** The host name of the `origin` remote (no user, no path), or null. A host only: a remote URL can hold a token. */
export function remoteHost(dir, o) {
  const url = git(dir, ["config", "--get", "remote.origin.url"], o)?.trim();
  if (!url) return null;
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]*@)?([A-Za-z0-9.-]+)(?::\d+)?[:/]/.exec(url);
  return m ? m[1].toLowerCase().slice(0, 100) : null;
}

/** The files `git status` lists as not clean: [{status, path}] (untracked as "?"), or null. Over MAX_FILES is null. */
export function statusFiles(dir, o) {
  const out = git(dir, ["status", "--porcelain=v1", "-z", "--untracked-files=normal"], o);
  if (out === null) return null;
  const t = out.split("\0");
  const rows = [];
  for (let i = 0; i < t.length; i++) {
    const rec = t[i];
    if (!rec) continue;
    const m = /^(.)(.) (.+)$/s.exec(rec);
    if (!m) return null;
    const x = m[1] === "?" ? "?" : (m[1] !== " " ? m[1] : m[2]);
    rows.push({ status: x, path: m[3] });
    if (m[1] === "R" || m[1] === "C") i++; // the old name follows as its own record
    if (rows.length > MAX_FILES) return null;
  }
  return rows;
}

/**
 * The repository's common git dir and this checkout's top folder in ONE git call (what a handoff is keyed by, with the branch).
 * → { commonDir, worktree } as the operating system spells them, or null when `dir` is not in a repository.
 */
export function repoDirs(dir, o) {
  // A plain repository needs no git process (git-safe's plainGitDir).
  const quick = isDir(dir) ? plainGitDir(dir) : null;
  if (quick) return { commonDir: quick.gitDir, worktree: quick.top };
  const out = git(dir, ["rev-parse", "--git-common-dir", "--show-toplevel"], o);
  const lines = out?.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines || lines.length < 2) return null;
  try {
    return { commonDir: fs.realpathSync.native(path.resolve(dir, lines[0])), worktree: fs.realpathSync.native(path.resolve(dir, lines[1])) };
  } catch {
    return null;
  }
}

/**
 * One porcelain v2 record → {status, path} as v1 names it (the index letter, else the worktree letter; "?" untracked), or null.
 *   1 XY sub mH mI mW hH hI path   2 XY sub mH mI mW hH hI Xscore path   u XY sub m1 m2 m3 mW h1 h2 h3 path   ? path
 */
function statusV2Row(rec) {
  if (rec.startsWith("? ")) return rec.length > 2 ? { status: "?", path: rec.slice(2) } : null;
  const fields = { 1: 8, 2: 9, u: 10 }[rec[0]];
  if (!fields || rec[1] !== " ") return null;
  const parts = rec.split(" ");
  if (parts.length <= fields) return null;
  const xy = parts[1];
  if (!/^[A-Z.]{2}$/.test(xy)) return null;
  const p = parts.slice(fields).join(" ");
  return p ? { status: xy[0] !== "." ? xy[0] : xy[1], path: p } : null;
}

/**
 * One read-only look at the checkout for a handoff: HEAD, the branch, the files `git status` lists, and a fingerprint of the working tree
 * (HEAD, the status output without its tracking part, and the size, time and mode of every listed file). One git call; it writes nothing, so a hook may
 * call it. The fingerprint compares only with another snapshot of the same repository ("may have changed", never "passed"): it is not verify's
 * tree hash. → { head, branch, files: [{status, path}], hash } or null (git failed, no time, more than 2,000 files listed).
 */
export function snapshot(dir, o) {
  return snapshotOf(dir, git(dir, SNAPSHOT_ARGS, o));
}

// One git call: porcelain v2's `# branch.oid` header is HEAD (`(initial)` before the first commit), `# branch.head` the branch.
const SNAPSHOT_ARGS = Object.freeze(["status", "--porcelain=v2", "-z", "--branch", "--untracked-files=normal"]);
const prefetched = new Map(); // dir -> Promise<string | null>

/**
 * Start snapshot's `git status` now, in the background, so it overlaps other work (the Stop's tree fingerprint); snapshotAsync for the same
 * folder then takes its output. Bounded by the same budget as a sync call; any failure is a null that snapshotAsync answers by asking again.
 */
export function prefetchSnapshot(dir, o) {
  o ??= {};
  const ms = budgetMs(o);
  if (!ms || !isDir(dir) || prefetched.has(dir)) return;
  let p;
  let cancel = () => {};
  try {
    const run = safeGitAsync(dir, o.env ?? process.env)(SNAPSHOT_ARGS, { timeout: ms, maxBuffer: MAX_OUTPUT });
    cancel = run.cancel;
    p = run.catch(() => null);
  } catch {
    p = Promise.resolve(null);
  }
  p.cancel = cancel;
  prefetched.set(dir, p);
}

/** Kill every prefetch nobody took (the Stop's chain ended before the draft step ran): none may hold the hook process open. */
export function cancelPrefetches() {
  for (const p of prefetched.values()) p.cancel?.();
  prefetched.clear();
}

/** snapshot(), from a prefetched status when one was started for `dir` (and answered), else one sync git call. */
export async function snapshotAsync(dir, o) {
  const p = prefetched.get(dir);
  if (p) {
    prefetched.delete(dir);
    const out = await p;
    if (out !== null) return snapshotOf(dir, out);
  }
  return snapshot(dir, o);
}

function snapshotOf(dir, out) {
  if (out === null) return null;
  const recs = out.split("\0");
  let oid = null;
  let branchName = null;
  const files = [];
  for (let i = 0; i < recs.length; i++) {
    const rec = recs[i];
    if (!rec) continue;
    if (rec.startsWith("# ")) {
      const h = /^# branch\.(oid|head) (.+)$/s.exec(rec);
      if (h?.[1] === "oid") oid = h[2];
      else if (h?.[1] === "head") branchName = h[2] === "(detached)" || /[\0\r\n]/.test(h[2]) ? null : h[2];
      continue;
    }
    const f = statusV2Row(rec);
    if (!f) return null;
    files.push(f);
    if (rec.startsWith("2 ")) i++; // a rename or copy: the old name follows as its own record
    if (files.length > MAX_STAT_FILES) return null;
  }
  const head = oid && /^[0-9a-f]{40,64}$/.test(oid) ? oid : null;
  let top;
  try {
    top = fs.realpathSync(dir);
  } catch {
    return null;
  }
  const h = createHash("sha256");
  h.update(`head\0${head ?? ""}\0`);
  for (const f of files) {
    let st = null;
    try {
      st = fs.lstatSync(path.join(top, f.path));
    } catch {
      // deleted: part of the fingerprint as "gone"
    }
    h.update(`${f.status}\0${f.path}\0${st ? `${st.size}:${Math.trunc(st.mtimeMs)}:${st.mode}` : "gone"}\0`);
  }
  return { head, branch: branchName, files, hash: h.digest("hex") };
}
