// flows' one way to run git from package code: no shell, through safe-spawn's resolved git; every call is
//   git --no-optional-locks -c core.fsmonitor=false -C <dir> <allow-listed subcommand> …
// with GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE / GIT_CONFIG_* and friends dropped from the
// environment (a temp index is passed explicitly), and never a config write: settings travel as
// `-c` (a sandboxed run can't write .git/config). `flows context`, `flows state`, the leak check,
// verify and `flows-apply` all use it; STATUS_ARGS is the hardened status line, the only one.

import fs from "node:fs";
import path from "node:path";
import { execFileSyncNoShell, resolveGit, resolvedArgv } from "../safe-spawn.mjs";

/** The hardened status line (porcelain v2, NUL-separated, untracked listed, submodules ignored). */
export const STATUS_ARGS = Object.freeze(["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--ignore-submodules=all"]);
export const HARDENED = Object.freeze(["--no-optional-locks", "-c", "core.fsmonitor=false"]);

/** Read-only subcommands: context, state, verify and the leak check. */
export const GIT_READ_ONLY = Object.freeze(["status", "rev-parse", "check-ignore", "ls-tree", "version", "ls-files", "for-each-ref", "log", "cat-file", "hash-object", "diff", "var", "config", "check-attr"]);
/** What `flows-apply` adds: temp-index snapshots, create-only refs, merge-file. */
export const GIT_APPLY_WRITES = Object.freeze(["read-tree", "add", "write-tree", "commit-tree", "update-ref", "merge-file"]);

/** Variables that would point git somewhere else than the project. */
export const GIT_ENV_DROP = Object.freeze(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_CONFIG", "GIT_EXTERNAL_DIFF", "GIT_EXEC_PATH"]);

export function cleanGitEnv(env) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !GIT_ENV_DROP.includes(k) && !/^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)));
  out.GIT_OPTIONAL_LOCKS = "0";
  out.GIT_TERMINAL_PROMPT = "0";
  return out;
}

const slash = (p) => path.resolve(p).replaceAll("\\", "/");
const sameFile = (a, b) => (process.platform === "win32" || process.platform === "darwin" ? slash(a).toLowerCase() === slash(b).toLowerCase() : slash(a) === slash(b));

/**
 * What a workspace's `.git` file says: the git folder it points at (absolute), or null when it isn't
 * a plain file of one `gitdir: <path>` line. A link, a folder or anything longer is null.
 */
export function readWorktreeLink(dir) {
  try {
    const f = path.join(dir, ".git");
    if (!fs.lstatSync(f).isFile()) return null;
    const text = fs.readFileSync(f, "utf8");
    if (text.length > 4096) return null;
    const m = /^gitdir: ([^\r\n]+)\r?\n?$/.exec(text);
    return m ? path.resolve(dir, m[1]) : null;
  } catch {
    return null;
  }
}

const realOr = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
/** Does `dir`'s `.git` file still point at `gitDir`? */
export const linkIs = (dir, gitDir) => {
  const l = readWorktreeLink(dir);
  return l !== null && sameFile(realOr(l), realOr(gitDir));
};

/**
 * The git folder a run's workspace (or part) must have: `<common>/worktrees/<name>`, read from its `.git`
 * file while nobody but the main thread can have written it, and checked to be a direct child of the
 * common folder's `worktrees/`. → the absolute path or throws.
 */
export function workspaceGitDir(dir, common, { real = fs.realpathSync } = {}) {
  const gd = readWorktreeLink(dir);
  if (!gd) throw new Error("the workspace's .git is not a plain `gitdir:` file");
  const wts = path.join(real(common), "worktrees");
  let rgd;
  try {
    rgd = real(gd);
  } catch {
    throw new Error("the workspace's git folder doesn't exist");
  }
  if (!sameFile(path.dirname(rgd), wts) || path.basename(rgd) === "") throw new Error("the workspace's .git points outside the repository's worktrees folder");
  return rgd;
}

/**
 * A git runner for one folder. `allow` lists the subcommands it may run (default: read-only);
 * anything else throws before spawning. `hash-object -w` is refused unless "hash-object-w" is
 * allowed. → (args, {indexFile, input, config}) => { status, out: Buffer }
 */
export function gitRunner(dir, { env = process.env, resolve = resolveGit, allow = GIT_READ_ONLY, timeout = 15000, workspace = null } = {}) {
  let resolved;
  let overrides = null;
  const base = cleanGitEnv(env);
  // Every filter the user's configuration defines is switched off for this runner (see filterEnv).
  const filterOverrides = (names) => (overrides ??= filterEnv(names()));
  // A run agent can write inside its workspace, so the main thread never lets git discover the repository
  // from it: `workspace: { gitDir }` pins `--git-dir`/`--work-tree` to the folder `flows state pointer`
  // recorded, takes no attributes file but the tree's own, and first checks that `.git` still says so.
  if (workspace) base.GIT_ATTR_NOSYSTEM = "1";
  const run = (args, { indexFile = null, input = undefined, config = [] } = {}) => {
    if (workspace && !linkIs(dir, workspace.gitDir)) throw new Error("the workspace's .git no longer points at the run's git folder; flows runs no git there");
    if (!allow.includes(args[0])) throw new Error(`flows runs no git ${args[0]} here`);
    if (args[0] === "config" && !(args.length === 3 && args[1] === "--get") && !(args.length === 4 && args[1] === "--bool" && args[2] === "--get")) throw new Error("flows reads git config with --get only");
    if (args[0] === "hash-object" && args.includes("-w") && !allow.includes("hash-object-w")) throw new Error("flows runs no git hash-object -w here");
    resolved ??= resolve({ env });
    // in a workspace a diff never runs an external program or a text conversion, whatever the caller passed
    if (workspace && ["diff", "log", "show"].includes(args[0])) args = [args[0], "--no-ext-diff", "--no-textconv", ...args.slice(1)];
    const cfg = config.flatMap((c) => ["-c", c]);
    const pin = workspace ? ["-c", "core.attributesFile=/dev/null", "-C", dir, `--git-dir=${workspace.gitDir}`, `--work-tree=${dir}`] : ["-C", dir];
    const full = [...HARDENED, ...cfg, ...pin, ...args];
    const [cmd, argv] = resolvedArgv(resolved, full);
    let e2 = indexFile ? { ...base, GIT_INDEX_FILE: indexFile } : base;
    if (workspace) e2 = { ...e2, ...filterOverrides(() => listFilterNames(resolved, [...HARDENED, "-c", "core.attributesFile=/dev/null", "-C", dir, `--git-dir=${workspace.gitDir}`, `--work-tree=${dir}`], base)) };
    if (typeof input === "string") input = Buffer.from(input, "utf8");
    try {
      return { status: 0, out: execFileSyncNoShell(cmd, argv, { env: e2, encoding: "buffer", input, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "ignore"], timeout, maxBuffer: 256 * 1024 * 1024 }) };
    } catch (e) {
      if (typeof e.status === "number") return { status: e.status, out: e.stdout ?? Buffer.alloc(0) };
      throw e;
    }
  };
  run.dir = dir;
  return run;
}

/**
 * The names of every `filter.<name>.*` the configuration defines (read with `config --list`, which runs no filter).
 */
function listFilterNames(resolved, pin, env) {
  const [cmd, argv] = resolvedArgv(resolved, [...pin, "config", "-z", "--list", "--includes"]);
  let out;
  try {
    out = execFileSyncNoShell(cmd, argv, { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 });
  } catch {
    return [];
  }
  const filters = new Set();
  const drivers = new Set();
  for (const rec of out.split("\0")) {
    const key = rec.split("\n")[0];
    const m = /^filter\.(.+)\.(clean|smudge|process|required)$/i.exec(key);
    if (m) filters.add(m[1]);
    const d = /^diff\.(.+)\.(textconv|command|cachetextconv)$/i.exec(key);
    if (d) drivers.add(d[1]);
  }
  return { filters: [...filters], drivers: [...drivers] };
}

/**
 * Environment that blanks every named filter's commands (`filter.<name>.clean`, `smudge`, `process`) and
 * its `required` flag, and every diff driver's `textconv` and `command`, through GIT_CONFIG_COUNT/KEY_n/VALUE_n:
 * an empty command runs nothing. A workspace's `.gitattributes` can come from a patch an agent wrote, and may
 * name a filter or diff driver the user configured for their own files; this keeps git from running it on the
 * main thread.
 */
export function filterEnv({ filters = [], drivers = [] } = {}) {
  const env = {};
  let n = 0;
  const set = (key, v) => {
    env[`GIT_CONFIG_KEY_${n}`] = key;
    env[`GIT_CONFIG_VALUE_${n}`] = v;
    n++;
  };
  for (const name of filters) for (const [k, v] of [["clean", ""], ["smudge", ""], ["process", ""], ["required", "false"]]) set(`filter.${name}.${k}`, v);
  for (const name of drivers) for (const k of ["textconv", "command"]) set(`diff.${name}.${k}`, "");
  if (n) env.GIT_CONFIG_COUNT = String(n);
  return env;
}

/**
 * A runner for a run's workspace or part folder (`dir`), pinned to the git folder the run recorded
 * (`run.wtGitDirs[dir]`, written by `flows state pointer`; a run from before that derives
 * `<common>/worktrees/<name>`).
 */
export function workspaceRunner(run, dir, opts = {}) {
  const gitDir = run.wtGitDirs?.[dir] ?? path.join(run.common, "worktrees", path.basename(dir));
  // no `status` here: it runs clean filters to compare files; verify and the leak check use ls-files and hash-object --no-filters
  return gitRunner(dir, { allow: GIT_READ_ONLY.filter((c) => c !== "status"), ...opts, workspace: { gitDir } });
}

/**
 * The hooks folder `core.hooksPath` names, relative to the tree `git` runs in (forward slashes, "" for the
 * tree's top), or null when it is unset or outside the tree.
 */
export function hooksFolder(git) {
  try {
    const r = git(["config", "--get", "core.hooksPath"]);
    const v = r.status === 0 ? r.out.toString("utf8").replace(/\n$/, "") : "";
    if (!v || v.startsWith("~")) return null;
    const top = realOr(must(git, ["rev-parse", "--show-toplevel"]));
    const rel = path.relative(top, realOr(path.resolve(top, v)));
    return rel.startsWith("..") || path.isAbsolute(rel) ? null : rel.replaceAll("\\", "/");
  } catch {
    return null;
  }
}

/** The branch HEAD is on (`refs/heads/x`), or `detached at <sha>`. */
export function headRef(git) {
  const name = must(git, ["rev-parse", "--symbolic-full-name", "HEAD"]);
  return name && name !== "HEAD" ? name : `detached at ${must(git, ["rev-parse", "-q", "--verify", "HEAD"])}`;
}

/** Run and return trimmed stdout, or throw with the subcommand named. */
export function must(git, args, opts) {
  const r = git(args, opts);
  if (r.status !== 0) throw new Error(`git ${args[0]} failed (exit ${r.status})`);
  return r.out.toString("utf8").replace(/\n$/, "");
}
