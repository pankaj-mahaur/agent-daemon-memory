// Which folders the model-callable verify tools may work in, and the worktree facts the
// verify state records.
//
//   resolveVerifyCwd(cwd, projectDir)  -> { ok: true, dir, worktree } | { ok: false, error }
//   worktreeOf(dir)                    the work tree path of dir's repository (the git common
//                                      dir's), recorded in the run state so a project-level status
//                                      can find a linked worktree's runs without scanning folders
//   listWorktrees(dir)                 every work tree of dir's repository, real paths
//
// The gate (S-VX): a tool's `cwd` is accepted only when it is this server's project folder, or a
// linked git worktree of the same repository: `git rev-parse --git-common-dir` is the same folder,
// the folder is a work tree's top, and the project's own `git worktree list` names it. Anything
// else (another repo, a symlink into one, a subfolder, a path with `..` that lands elsewhere, a
// folder that only claims to be a worktree) is refused. git runs with no shell and no fsmonitor,
// and a git error refuses: the gate fails closed.

import fs from "node:fs";
import path from "node:path";
import { resolveCommand, resolvedArgv, execFileSyncNoShell } from "../safe-spawn.mjs";

const GIT_ENV_DROP = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES"];

function git(cwd, args, env) {
  try {
    const clean = { ...env };
    for (const k of GIT_ENV_DROP) delete clean[k];
    const [cmd, argv] = resolvedArgv(resolveCommand("git", { env: clean }), ["-c", "core.fsmonitor=false", ...args]);
    return execFileSyncNoShell(cmd, argv, { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: 15000, env: clean });
  } catch {
    return null;
  }
}

const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
};
const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const key = (p) => (process.platform === "win32" ? String(p).toLowerCase() : String(p));
export const samePath = (a, b) => a != null && b != null && key(a) === key(b);

/** The shared git folder (real path) of the repository dir belongs to, or null. */
export function commonDir(dir, env = process.env) {
  const out = git(dir, ["rev-parse", "--git-common-dir"], env)?.trim();
  return out ? real(path.resolve(dir, out)) : null;
}

/** The top (real path) of the work tree dir is in, or null. */
function topLevel(dir, env) {
  const out = git(dir, ["rev-parse", "--show-toplevel"], env)?.trim();
  return out ? real(out) : null;
}

/** The main work tree of dir's repository: the common dir's parent for a normal `.git`, else the common dir itself. */
export function worktreeOf(dir, env = process.env) {
  const common = commonDir(dir, env);
  if (!common) return null;
  return path.basename(common) === ".git" ? path.dirname(common) : common;
}

/** Every work tree of dir's repository (the main one and the linked ones), as real paths. */
export function listWorktrees(dir, env = process.env) {
  const out = git(dir, ["worktree", "list", "--porcelain"], env);
  if (!out) return [];
  const list = [];
  for (const line of out.split(/\r?\n/)) {
    if (!line.startsWith("worktree ")) continue;
    const r = real(line.slice("worktree ".length));
    if (r) list.push(r);
  }
  return list;
}

const refuse = (why) => ({ ok: false, error: `cwd refused: ${why}. Pass no cwd (this project's folder), or a linked git worktree of this project's repository.` });

/**
 * @param {string|undefined} cwd what the caller passed; a relative path is taken from the project folder
 * @param {string} projectDir the server's project folder
 */
export function resolveVerifyCwd(cwd, projectDir, { env = process.env } = {}) {
  if (!projectDir || typeof projectDir !== "string") return refuse("this server has no project folder");
  const project = real(projectDir);
  if (!project || !isDir(project)) return refuse("the project folder is not readable");
  if (cwd === undefined || cwd === null || cwd === "") return { ok: true, dir: path.resolve(projectDir), worktree: false };
  if (typeof cwd !== "string" || cwd.length > 1024 || /[\0\r\n]/.test(cwd)) return refuse("it is not a folder path");
  const dir = real(path.resolve(project, cwd));
  if (!dir || !isDir(dir)) return refuse("it is not an existing folder");
  if (samePath(dir, project)) return { ok: true, dir: path.resolve(projectDir), worktree: false };
  const mine = commonDir(project, env);
  const theirs = commonDir(dir, env);
  if (!mine || !theirs || !samePath(mine, theirs)) return refuse("it is not a work tree of this project's repository");
  if (!samePath(topLevel(dir, env), dir)) return refuse("it is not the top of a work tree");
  if (!listWorktrees(project, env).some((w) => samePath(w, dir))) return refuse("this project's repository does not list it as a worktree");
  return { ok: true, dir, worktree: true };
}
