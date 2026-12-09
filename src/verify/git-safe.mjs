// git for verify, with nothing from the repo able to run code.
//
// A repo controls more of git than it looks: `.gitattributes` names a filter or a textconv driver, and
// the repo's own `.git/config` says what command that driver runs. `git add` (the tree fingerprint),
// `git diff`, `git status` and `git worktree add` (clean, smudge and process filters, textconv, hooks)
// would run it, in the Stop hook, in verify_status and in verify_run, under the user's account.
//
//   safeGit(dir, env, { drop })  -> run(args, { timeout, maxBuffer, stdio, extra }) -> stdout text
//   safeGitPrefix(resolved, dir, env)   the `-c` arguments: no fsmonitor, no attributes file, no hooks, and every
//                                       filter driver the config names set to nothing (clean, smudge, process, required)
//   safeGitEnv(env, { extra, drop })    the environment: no system config or attributes, no external diff, no git dir overrides
//
// A filter that is off means git sees the raw file: an LFS repo's tree fingerprint covers the file's content, not
// its pointer. The fingerprint is only compared with itself, so a difference reads as stale, never as a pass.
// Diffs also pass --no-textconv and --no-ext-diff (see `diffArgs`).

import { resolveCommand, resolvedArgv, execFileSyncNoShell } from "../safe-spawn.mjs";

const NULL_DEVICE = process.platform === "win32" ? "NUL" : "/dev/null";
export const GIT_ENV_DROP = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES"];

/** Arguments every verify diff takes: no textconv driver, no external diff program. */
export const diffArgs = ["--no-textconv", "--no-ext-diff"];

export const STATIC_CONFIG = Object.freeze(["-c", "core.fsmonitor=false", "-c", "core.quotepath=off", "-c", `core.attributesFile=${NULL_DEVICE}`, "-c", `core.hooksPath=${NULL_DEVICE}`]);

/** The environment git runs in. `extra` wins over the drops (a temporary GIT_INDEX_FILE). */
export function safeGitEnv(env = process.env, { extra = {}, drop = GIT_ENV_DROP } = {}) {
  const e = { ...env, ...extra };
  for (const k of drop) if (!(k in extra)) delete e[k];
  delete e.GIT_EXTERNAL_DIFF;
  delete e.GIT_ASKPASS;
  delete e.GIT_SSH_COMMAND;
  delete e.GIT_PAGER;
  e.GIT_ATTR_NOSYSTEM = "1";
  e.GIT_CONFIG_NOSYSTEM = "1";
  e.GIT_TERMINAL_PROMPT = "0";
  return e;
}

/** `-c filter.<name>.<x>=` for every filter driver the config names (reading the config runs nothing). */
function filterOverrides(resolved, dir, env, timeout = 10000) {
  let out = "";
  try {
    const [cmd, argv] = resolvedArgv(resolved, ["-c", "core.fsmonitor=false", "config", "-z", "--get-regexp", "^filter\\."]);
    out = execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: Math.min(timeout, 10000), env });
  } catch (e) {
    // Exit 1 is "no such key": no filters. Anything else (a timeout, git missing) fails closed: the call is not run unneutralised.
    if (e?.status === 1) return [];
    throw e;
  }
  const names = new Set();
  for (const rec of out.split("\0")) {
    const key = rec.split("\n")[0];
    const m = /^filter\.(.+)\.(clean|smudge|process|required)$/i.exec(key);
    if (m) names.add(m[1]);
  }
  const args = [];
  for (const n of names) args.push("-c", `filter.${n}.clean=`, "-c", `filter.${n}.smudge=`, "-c", `filter.${n}.process=`, "-c", `filter.${n}.required=false`);
  return args;
}

export function safeGitPrefix(resolved, dir, env = process.env, timeout = 10000) {
  return [...STATIC_CONFIG, ...filterOverrides(resolved, dir, safeGitEnv(env), timeout)];
}

/**
 * A git runner for one folder. The filter list is read once per runner.
 * @param {{ drop?: string[] }} [o]
 */
export function safeGit(dir, env = process.env, { drop = GIT_ENV_DROP } = {}) {
  let resolved = null;
  let prefix = null;
  return (args, { timeout = 30000, maxBuffer = 16 * 1024 * 1024, stdio, extra = {}, input } = {}) => {
    const e = safeGitEnv(env, { extra, drop });
    resolved ??= resolveCommand("git", { env: e });
    prefix ??= safeGitPrefix(resolved, dir, e, timeout);
    const [cmd, argv] = resolvedArgv(resolved, [...prefix, ...args]);
    return execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer, stdio: stdio ?? [input === undefined ? "ignore" : "pipe", "pipe", "ignore"], timeout, env: e, ...(input === undefined ? {} : { input }) });
  };
}
