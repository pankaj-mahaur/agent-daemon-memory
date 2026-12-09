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

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

// Where the config git reads lives, found without spawning git: the repository's own (and a linked worktree's common
// one), the user's global files, and any file one of them includes. Their size and mtime are the signature that says
// the filter list read for this folder is still the list: git config is read again as soon as any of them changes.
function configFiles(dir, env) {
  const files = new Set();
  const add = (f) => f && files.add(path.resolve(f));
  let d = path.resolve(dir);
  for (let i = 0; i < 64; i++) {
    const dot = path.join(d, ".git");
    let st = null;
    try {
      st = fs.statSync(dot);
    } catch {}
    if (st?.isDirectory()) {
      add(path.join(dot, "config"));
      add(path.join(dot, "config.worktree"));
      break;
    }
    if (st?.isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dot, "utf8"));
      if (!m) return null;
      const gitdir = path.resolve(d, m[1].trim());
      add(path.join(gitdir, "config.worktree"));
      let common = gitdir;
      try {
        common = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim());
      } catch {}
      add(path.join(common, "config"));
      break;
    }
    const up = path.dirname(d);
    if (up === d) return null; // not a git folder: let git say so
    d = up;
  }
  const home = env.HOME || env.USERPROFILE || os.homedir();
  add(env.GIT_CONFIG_GLOBAL || path.join(home, ".gitconfig"));
  add(path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "git", "config"));
  // Included files, to a depth of 4: any `path = ...` line in a file we read.
  let frontier = [...files];
  for (let depth = 0; depth < 4 && frontier.length; depth++) {
    const next = [];
    for (const f of frontier) {
      let text = "";
      try {
        text = fs.readFileSync(f, "utf8");
      } catch {
        continue;
      }
      for (const m of text.matchAll(/^\s*path\s*=\s*"?([^"\r\n]+?)"?\s*$/gim)) {
        const p = m[1].startsWith("~/") ? path.join(home, m[1].slice(2)) : path.resolve(path.dirname(f), m[1]);
        if (!files.has(p)) {
          files.add(p);
          next.push(p);
        }
      }
    }
    frontier = next;
  }
  return [...files].sort();
}

const signatureOf = (list) =>
  list
    .map((f) => {
      try {
        const st = fs.statSync(f);
        return `${f}:${st.size}:${st.mtimeMs}`;
      } catch {
        return `${f}:none`;
      }
    })
    .join("|");

const filterCache = new Map(); // dir -> { sig, args }

/** The filter driver names the config files themselves declare: `[filter "name"]` (or the old `[filter.name]`) sections. */
function filterNamesIn(list) {
  const names = new Set();
  for (const f of list) {
    let text = "";
    try {
      text = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(/^\s*\[\s*filter(?:\s+"((?:[^"\\]|\\.)*)"|\.([^\s\]]+))\s*\]/gim)) names.add((m[1] ?? m[2]).replace(/\\(.)/g, "$1"));
  }
  return names;
}

const overridesFor = (names) => {
  const args = [];
  for (const n of names) args.push("-c", `filter.${n}.clean=`, "-c", `filter.${n}.smudge=`, "-c", `filter.${n}.process=`, "-c", `filter.${n}.required=false`);
  return args;
};

/** `-c filter.<name>.<x>=` for every filter driver the config names (reading the config runs nothing). */
function filterOverrides(resolved, dir, env, timeout = 10000) {
  let sig = null;
  let list = null;
  try {
    list = configFiles(dir, env);
    sig = list ? signatureOf(list) : null;
  } catch {
    sig = null;
  }
  const hit = sig ? filterCache.get(dir) : null;
  if (hit && hit.sig === sig) return hit.args;
  // The config files are all known (includes followed, any `path =` counted as one), so their filter sections are read
  // here without spawning git; git itself is asked only when the files can't be located.
  if (list) {
    const args = overridesFor(filterNamesIn(list));
    if (filterCache.size > 50) filterCache.clear();
    filterCache.set(dir, { sig, args });
    return args;
  }
  let out = "";
  try {
    const [cmd, argv] = resolvedArgv(resolved, ["-c", "core.fsmonitor=false", "config", "-z", "--get-regexp", "^filter\\."]);
    out = execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: Math.min(timeout, 10000), env });
  } catch (e) {
    // Exit 1 is "no such key": no filters. Anything else (a timeout, git missing) fails closed: the call is not run unneutralised.
    if (e?.status !== 1) throw e;
  }
  const names = new Set();
  for (const rec of out.split("\0")) {
    const key = rec.split("\n")[0];
    const m = /^filter\.(.+)\.(clean|smudge|process|required)$/i.exec(key);
    if (m) names.add(m[1]);
  }
  const args = [];
  for (const n of names) args.push("-c", `filter.${n}.clean=`, "-c", `filter.${n}.smudge=`, "-c", `filter.${n}.process=`, "-c", `filter.${n}.required=false`);
  if (sig) {
    if (filterCache.size > 50) filterCache.clear();
    filterCache.set(dir, { sig, args });
  }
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
