// The tree fingerprint of a folder: the git tree of its working tree (tracked and untracked files, not
// ignored ones), as flows' snapshot lines make it (`read-tree HEAD`, `add -A`, `write-tree` on a temporary
// index, with the run's `.flows-meta` folder left out). A verify run stores it in its record, so a later
// reader can tell whether the tree it is looking at is the tree the checks ran on: a pass from round 1 is
// not a pass for round 2's edits.
//
//   treeOf(dir, {env})        the tree sha of dir's working tree, or null (not a git folder, a git error)
//   treeOfRef(dir, ref, env)  the tree sha of a ref or sha in dir's repository, or null
//
// git runs with no shell and no fsmonitor; the index is a temporary file in the verify folder and never the
// repository's own, so the user's index is untouched. A failure gives null and a null fingerprint never matches.

import fs from "node:fs";
import path from "node:path";
import { resolveCommand, resolvedArgv, execFileSyncNoShell } from "../safe-spawn.mjs";
import { verifyDir, writePrivate } from "./state.mjs";

export const META_FOLDER = ".flows-meta";
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const DROP = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES"];

// `timeout` is ms, or an absolute deadline ({deadline}: ms since the epoch) from which each call takes what is left.
function runGit(dir, args, env, extra = {}, timeout = 30000) {
  if (typeof timeout === "object") timeout = Math.max(1, Math.min(timeout.timeoutMs ?? 30000, timeout.deadline - Date.now()));
  const clean = { ...env, ...extra };
  for (const k of DROP) if (!(k in extra)) delete clean[k];
  const [cmd, argv] = resolvedArgv(resolveCommand("git", { env: clean }), ["-c", "core.fsmonitor=false", "-c", "core.quotepath=off", ...args]);
  return execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout, env: clean }).trim();
}

export function treeOf(dir, { env = process.env, timeoutMs = 30000, deadline = Infinity } = {}) {
  const budget = { timeoutMs, deadline };
  const index = path.join(verifyDir(dir, { env }), `tree-${process.pid}-${Date.now()}.index`);
  try {
    writePrivate(index, ""); // creates the folder, 0700
    fs.rmSync(index, { force: true });
    const e = { GIT_INDEX_FILE: index };
    runGit(dir, ["read-tree", "HEAD"], env, e, budget);
    runGit(dir, ["add", "-A", "--", ":/", `:(exclude,literal)${META_FOLDER}`], env, e, budget);
    const sha = runGit(dir, ["write-tree"], env, e, budget);
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  } finally {
    fs.rmSync(index, { force: true });
  }
}

export function treeOfRef(dir, ref, { env = process.env } = {}) {
  if (typeof ref !== "string" || !ref || ref.startsWith("-") || /[\0\r\n]/.test(ref) || ref.length > 200) return null;
  try {
    const sha = runGit(dir, ["rev-parse", "--verify", "-q", "--end-of-options", `${ref}^{tree}`], env);
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/** The paths that differ between two trees (or tree-ish refs) of dir's repository, or null on a git error. */
export function changedPaths(dir, a, b, { env = process.env, timeoutMs = 30000, deadline = Infinity } = {}) {
  for (const x of [a, b]) if (typeof x !== "string" || !x || x.startsWith("-") || /[\0\r\n]/.test(x) || x.length > 200) return null;
  try {
    return runGit(dir, ["diff-tree", "-r", "--name-only", "-z", a, b], env, {}, { timeoutMs, deadline }).split("\0").filter(Boolean);
  } catch {
    return null;
  }
}
