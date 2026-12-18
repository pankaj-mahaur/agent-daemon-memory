// git for verify, with nothing from the repo able to run code.
//
// A repo controls more of git than it looks: `.gitattributes` names a filter or a textconv driver, and
// the repo's own `.git/config` says what command that driver runs. `git add` (the tree fingerprint),
// `git diff`, `git status` and `git worktree add` (clean, smudge and process filters, textconv, hooks)
// would run it, in the Stop hook, in verify_status and in verify_run, under the user's account.
//
//   safeGit(dir, env, { drop })       -> run(args, { timeout, maxBuffer, stdio, extra, input }) -> stdout text
//   safeGitInvocation(resolved, dir, env, { extra, drop })  -> { args, env }: the `-c` arguments and the environment
//   safeGitEnv(env, { extra, drop })  the environment: no system config or attributes, no external diff, no git dir,
//                                     config, proxy or askpass overrides from the caller's environment
//
// Which filters exist is asked of git itself (`git config -z --list --includes --show-origin`, which runs no filter):
// the config files, the includes of includes, includeIf conditions, `[filter.Name]` and `[filter "na=me"]` all come out
// as keys, and no config text is parsed here. Every filter name found is set to nothing (clean, smudge, process; required
// false) through GIT_CONFIG_COUNT / GIT_CONFIG_KEY_n / GIT_CONFIG_VALUE_n, which carry a name with any character in it.
// A list that can't be parsed fails closed: the git call is not made. The list is cached per folder under the size and
// mtime of every file it came from (and every file those name as an include), so a changed config is re-read.
//
// A filter that is off means git sees the raw file: an LFS repo's tree fingerprint covers the file's content, not
// its pointer. The fingerprint is only compared with itself, so a difference reads as stale, never as a pass.
// Diffs also pass --no-textconv and --no-ext-diff (see `diffArgs`).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveCommand, resolvedArgv, execFileSyncNoShell, spawnResolved } from "../safe-spawn.mjs";

const NULL_DEVICE = process.platform === "win32" ? "NUL" : "/dev/null";
export const GIT_ENV_DROP = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES"];
// Never inherited: they add config of their own, or run a program.
const ALWAYS_DROP = ["GIT_CONFIG_COUNT", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_GLOBAL", "GIT_PROXY_COMMAND", "GIT_EXTERNAL_DIFF", "GIT_ASKPASS", "SSH_ASKPASS", "GIT_SSH_COMMAND", "GIT_SSH", "GIT_PAGER", "GIT_EDITOR", "GIT_SEQUENCE_EDITOR", "GIT_CONFIG_SYSTEM"];

/** Arguments every verify diff takes: no textconv driver, no external diff program. */
export const diffArgs = ["--no-textconv", "--no-ext-diff"];

export const STATIC_CONFIG = Object.freeze(["-c", "core.fsmonitor=false", "-c", "core.quotepath=off", "-c", `core.attributesFile=${NULL_DEVICE}`, "-c", `core.hooksPath=${NULL_DEVICE}`]);
// What reading the config itself runs: nothing, but the same guards apply.
const READ_CONFIG = Object.freeze(["-c", "core.fsmonitor=false", "-c", `core.hooksPath=${NULL_DEVICE}`]);

/** The environment git runs in. `extra` wins over the drops (a temporary GIT_INDEX_FILE). */
export function safeGitEnv(env = process.env, { extra = {}, drop = GIT_ENV_DROP } = {}) {
  const e = { ...env, ...extra };
  for (const k of drop) if (!(k in extra)) delete e[k];
  for (const k of ALWAYS_DROP) delete e[k];
  for (const k of Object.keys(e)) if (/^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)) delete e[k];
  e.GIT_ATTR_NOSYSTEM = "1";
  e.GIT_CONFIG_NOSYSTEM = "1";
  e.GIT_TERMINAL_PROMPT = "0";
  return e;
}

const signatureOf = (files) =>
  files
    .map((f) => {
      try {
        const st = fs.statSync(f);
        return `${f}:${st.size}:${st.mtimeMs}`;
      } catch {
        return `${f}:none`;
      }
    })
    .join("|");

// Where git looks for config without being told: the repository's own (a linked worktree's common one too), the user's
// global files. They are in the signature even when absent, so a file created later is noticed.
function baseConfigFiles(dir, env) {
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
      let text = "";
      try {
        text = fs.readFileSync(dot, "utf8");
      } catch {}
      const m = /^gitdir:\s*(.+)$/m.exec(text);
      if (m) {
        const gitdir = path.resolve(d, m[1].trim());
        add(path.join(gitdir, "config.worktree"));
        let common = gitdir;
        try {
          common = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim());
        } catch {}
        add(path.join(common, "config"));
      }
      break;
    }
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  const home = env.HOME || env.USERPROFILE || os.homedir();
  add(path.join(home, ".gitconfig"));
  add(path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "git", "config"));
  return [...files];
}

/**
 * The config git sees for `dir`, as { names: filter driver names, files: every file it came from or names as an include }.
 * Throws when the list can't be read or parsed (fail closed).
 */
function readConfig(resolved, dir, env, timeout) {
  // Quick answer without a git process: a filter driver needs the word "filter" in a config file, and a file git pulls in
  // needs "include" (include.path, includeIf). Neither word anywhere in the config files git reads (case aside) means no
  // filter exists; any other case asks git. (A substring test, not a parse: it can only over-ask.)
  const base = baseConfigFiles(dir, env);
  let possible = false;
  for (const f of base) {
    let text = "";
    try {
      const st = fs.statSync(f);
      if (st.size > 4 * 1024 * 1024) possible = true;
      else text = fs.readFileSync(f, "utf8");
    } catch {}
    if (/filter|include/i.test(text)) possible = true;
  }
  if (!possible) return { names: new Set(), files: base };
  const [cmd, argv] = resolvedArgv(resolved, [...READ_CONFIG, "config", "-z", "--list", "--includes", "--show-origin"]);
  let out;
  try {
    out = execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: Math.min(timeout, 10000), env });
  } catch (e) {
    // Not a repository (or no config at all): nothing to neutralise; git says so itself when the real call runs.
    if (e?.status === 128 || e?.status === 1) return { names: new Set(), files: baseConfigFiles(dir, env) };
    throw e;
  }
  const tokens = out.split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  if (tokens.length % 2 !== 0) throw new Error("verify: the git config list could not be parsed");
  const names = new Set();
  const files = new Set(baseConfigFiles(dir, env));
  const home = env.HOME || env.USERPROFILE || os.homedir();
  for (let i = 0; i < tokens.length; i += 2) {
    const origin = tokens[i];
    const nl = tokens[i + 1].indexOf("\n");
    const key = nl < 0 ? tokens[i + 1] : tokens[i + 1].slice(0, nl);
    const value = nl < 0 ? "" : tokens[i + 1].slice(nl + 1);
    if (!/^(file|blob|command line|standard input):/.test(origin) || !key) throw new Error("verify: the git config list could not be parsed");
    const from = origin.startsWith("file:") ? origin.slice(5) : null;
    if (from) files.add(path.resolve(from));
    const k = key.toLowerCase();
    if (/^filter\..+\.[^.]+$/.test(k)) names.add(key.slice("filter.".length, key.lastIndexOf(".")));
    else if (k === "include.path" || /^includeif\..+\.path$/.test(k)) {
      const p = value.startsWith("~/") ? path.join(home, value.slice(2)) : from ? path.resolve(path.dirname(from), value) : value;
      files.add(path.resolve(p));
    }
  }
  return { names, files: [...files] };
}

const cache = new Map(); // dir -> { files, sig, vars }

function filterVars(names) {
  const keys = [];
  for (const n of names) {
    keys.push([`filter.${n}.clean`, ""], [`filter.${n}.smudge`, ""], [`filter.${n}.process`, ""], [`filter.${n}.required`, "false"]);
  }
  const vars = { GIT_CONFIG_COUNT: String(keys.length) };
  keys.forEach(([k, v], i) => {
    vars[`GIT_CONFIG_KEY_${i}`] = k;
    vars[`GIT_CONFIG_VALUE_${i}`] = v;
  });
  return vars;
}

/** The GIT_CONFIG_* variables that switch off every filter driver the config names for `dir` (see the header). */
function filterEnv(resolved, dir, env, timeout = 10000) {
  const hit = cache.get(dir);
  if (hit && signatureOf(hit.files) === hit.sig) return hit.vars;
  const { names, files } = readConfig(resolved, dir, env, timeout);
  const vars = filterVars(names);
  if (cache.size > 50) cache.clear();
  cache.set(dir, { files, sig: signatureOf(files), vars });
  return vars;
}

/** `{ args, env }` for one git call in `dir`: the static `-c` arguments and the sanitised environment with the filters off. */
export function safeGitInvocation(resolved, dir, env = process.env, { extra = {}, drop = GIT_ENV_DROP, timeout = 10000 } = {}) {
  const clean = safeGitEnv(env, { extra, drop });
  return { args: [...STATIC_CONFIG], env: { ...clean, ...filterEnv(resolved, dir, clean, timeout) } };
}

/**
 * A git runner for one folder.
 * @param {{ drop?: string[] }} [o]
 */
/**
 * The repository above `dir` without a git process, for the common case only. → { gitDir, top } (real paths), or null whenever git's own
 * discovery could answer differently, and the caller then asks git:
 *   - the nearest `.git` is not a plain folder with a HEAD file, or it is a linked worktree (`commondir`);
 *   - a folder on the way is named `.git`, or looks like a bare repository itself (HEAD and objects/);
 *   - its config sets `core.worktree` or `core.bare = true` (a substring test that can only over-ask);
 *   - (not Windows) `.git` is owned by another user: git's safe.directory check would refuse it;
 *   - the walk crosses a filesystem boundary and GIT_DISCOVERY_ACROSS_FILESYSTEM is not set: git stops there.
 * safeGit drops GIT_DIR, GIT_WORK_TREE and GIT_CEILING_DIRECTORIES, so in the remaining case git's discovery is this same walk.
 * A git process costs 50-80 ms on Windows, and a Stop runs on every turn.
 */
export function plainGitDir(dir, { env = process.env, uid = typeof process.getuid === "function" ? process.getuid() : null } = {}) {
  if (typeof dir !== "string" || !dir || dir.includes("\0")) return null;
  let d;
  let dev;
  try {
    d = fs.realpathSync.native(path.resolve(dir));
    dev = fs.statSync(d).dev;
  } catch {
    return null;
  }
  const across = /^(1|true|yes|on)$/i.test(String(env.GIT_DISCOVERY_ACROSS_FILESYSTEM ?? ""));
  const isFile = (f) => {
    try {
      return fs.statSync(f).isFile();
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 256; i++) {
    if (path.basename(d).toLowerCase() === ".git") return null;
    let here;
    try {
      here = fs.statSync(d);
    } catch {
      return null;
    }
    if (!across && here.dev !== dev) return null;
    // A bare repository is a folder git discovers as one: HEAD and objects/ right here.
    if (isFile(path.join(d, "HEAD")) && fs.existsSync(path.join(d, "objects"))) return null;
    const dot = path.join(d, ".git");
    let st = null;
    try {
      st = fs.lstatSync(dot);
    } catch {
      // none here: look further up
    }
    if (st) {
      if (!st.isDirectory()) return null;
      if (process.platform !== "win32" && uid !== null && st.uid !== uid) return null;
      try {
        if (!isFile(path.join(dot, "HEAD")) || fs.existsSync(path.join(dot, "commondir"))) return null;
        const config = fs.readFileSync(path.join(dot, "config"), "utf8");
        if (/^\s*worktree\s*=/im.test(config) || /^\s*bare\s*=\s*(true|yes|on|1)\s*$/im.test(config)) return null;
        return { gitDir: fs.realpathSync.native(dot), top: d };
      } catch {
        return null;
      }
    }
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

// git's resolved path, per PATH and PATHEXT (git-safe drops neither): on Windows the lookup stats every PATH folder times every PATHEXT,
// and a Stop makes several runners. A hit is checked to still be a file; a miss is never kept.
const resolvedGit = new Map();
function resolveGitFor(env) {
  const get = (name) => env[Object.keys(env).find((k) => k.toUpperCase() === name) ?? name] ?? "";
  const key = `${get("PATH")}\0${get("PATHEXT")}`;
  const hit = resolvedGit.get(key);
  if (hit) {
    try {
      if (process.platform !== "win32" || fs.statSync(hit.file).isFile()) return hit;
    } catch {
      // gone: look again
    }
    resolvedGit.delete(key);
  }
  const r = resolveCommand("git", { env });
  if (r.cmd) {
    if (resolvedGit.size > 8) resolvedGit.clear();
    resolvedGit.set(key, r);
  }
  return r;
}

export function safeGit(dir, env = process.env, { drop = GIT_ENV_DROP } = {}) {
  let resolved = null;
  // One plain copy of the caller's environment, taken now: spreading process.env (a host object) on every call is slow, most of all on
  // Windows. So a change to process.env after this runner is made is not seen by it; make a new runner (they are cheap) to pick one up.
  if (env === process.env) env = { ...process.env };
  return (args, { timeout = 30000, maxBuffer = 16 * 1024 * 1024, stdio, extra = {}, input } = {}) => {
    resolved ??= resolveGitFor(safeGitEnv(env, { extra, drop }));
    const inv = safeGitInvocation(resolved, dir, env, { extra, drop, timeout });
    const [cmd, argv] = resolvedArgv(resolved, [...inv.args, ...args]);
    return execFileSyncNoShell(cmd, argv, { cwd: dir, encoding: "utf8", maxBuffer, stdio: stdio ?? [input === undefined ? "ignore" : "pipe", "pipe", "ignore"], timeout, env: inv.env, ...(input === undefined ? {} : { input }) });
  };
}

/**
 * safeGit's async twin, for a call that should overlap other work (the Stop's handoff status runs while the fingerprint does): the same
 * resolution, `-c` guards and environment, no shell. → Promise of stdout; rejects on a non-zero exit, a timeout (the child is killed) or
 * output over maxBuffer. The promise has `cancel()`: kill the child and reject. Never use it for a call that writes.
 */
export function safeGitAsync(dir, env = process.env, { drop = GIT_ENV_DROP } = {}) {
  if (env === process.env) env = { ...process.env }; // see safeGit
  return (args, { timeout = 30000, maxBuffer = 16 * 1024 * 1024, extra = {} } = {}) => {
    let cancel = () => {};
    const promise = new Promise((resolve, reject) => {
      let child;
      try {
        const resolved = resolveGitFor(safeGitEnv(env, { extra, drop }));
        const inv = safeGitInvocation(resolved, dir, env, { extra, drop, timeout });
        child = spawnResolved(resolved, [...inv.args, ...args], { cwd: dir, env: inv.env, stdio: ["ignore", "pipe", "ignore"] });
      } catch (e) {
        reject(e);
        return;
      }
      const chunks = [];
      let size = 0;
      let done = false;
      const end = (err, out) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) {
          try {
            child.kill();
          } catch {
            // gone
          }
          reject(err);
        } else resolve(out);
      };
      const timer = setTimeout(() => end(new Error("git: timed out")), Math.max(1, timeout));
      child.stdout.on("data", (c) => {
        size += c.length;
        if (size > maxBuffer) end(new Error("git: output too large"));
        else chunks.push(c);
      });
      child.on("error", (e) => end(e));
      child.on("close", (code) => end(code === 0 ? null : new Error(`git exited ${code}`), Buffer.concat(chunks).toString("utf8")));
      // Nobody wants the answer any more: kill the child and let go of its pipe and timer, so it cannot hold the process open.
      cancel = () => {
        child.stdout.destroy();
        child.unref();
        end(new Error("git: cancelled"));
      };
    });
    promise.cancel = () => cancel();
    return promise;
  };
}
