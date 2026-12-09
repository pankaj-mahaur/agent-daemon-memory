// The first-run trust gate for how a repo runs its own commands.
//
// verify runs the repo's tests: `npm test` runs whatever package.json says, `node_modules/.bin/stryker` is a file
// the repo ships. That is the repo's code under the user's account, so before verify runs it the user says yes, in
// their own terminal, for how this repo runs:
//
//   repoTrust(plan, cwd, { env })     what would run, its fingerprints, and whether each is trusted
//   grantFingerprints(root, fps)      record them, sealed (the CLI's `verify trust-repo`, after the user-only gate)
//   refusalText(trust, ...)           what a refused tool call says
//
// What the trust covers (per repo): the first run, and again when HOW THE REPO RUNS changes. A command's fingerprint
// is its argv, the tool's absolute resolved path (and its content unless the file is root-owned and not group- or
// world-writable), the package.json scripts it uses, any repo file it is handed, and the repo's run configuration
// (`howItRuns`): the full package.json files, the names of the lockfiles (not their content), .npmrc, .yarnrc*,
// .pnpmfile*, .nvmrc, pyproject.toml, setup.cfg, tox.ini, pytest.ini, every conftest.py, the jest, vitest, mocha and
// karma configs, tsconfig, Cargo.toml and build.rs, go.mod, .envrc and .env*, and the package.json files that a
// script reaches through `cd`, `--prefix` or a workspace flag.
//
// What it does not cover: the repo's test and source files. After the user trusted a repo, verify runs the repo's
// current code, exactly as `npm test` would. A pass is only as trustworthy as the repo's own tests.
//
// The record is sealed with the install's key (security/user-seal.mjs, purpose repoTrust): an unsigned or badly signed
// file trusts nothing.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { command as productCommand } from "../product.mjs";
import { findOnPath } from "../safe-spawn.mjs";
import { SEAL_PURPOSE, sealRecord, verifySealed } from "../security/user-seal.mjs";
import { resolveTool } from "./run.mjs";
import { STATE_FORMAT, writePrivate } from "./state.mjs";
import { scrubCommand } from "./evidence.mjs";

export const trustFilePath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "verify", "trusted-repos.json");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const MAX_FILE = 256 * 1024 * 1024;
const MAX_FPS = 400;

const digests = new Map(); // path:size:mtime -> digest, for the process
function fileDigest(f) {
  try {
    const st = fs.statSync(f);
    if (!st.isFile()) return "not-a-file";
    if (st.size > MAX_FILE) return `size:${st.size}:${st.mtimeMs}`;
    const k = `${f}:${st.size}:${st.mtimeMs}`;
    let d = digests.get(k);
    if (!d) {
      d = sha(fs.readFileSync(f));
      if (digests.size > 500) digests.clear();
      digests.set(k, d);
    }
    return d;
  } catch {
    return "missing";
  }
}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
const inside = (root, p) => {
  const r = path.relative(root, p);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

/** Root-owned and not group- or world-writable, file and folder (Windows: under the system or program folders). */
function systemOwned(file, env = process.env) {
  try {
    if (process.platform === "win32") {
      const f = file.toLowerCase();
      return [env.SystemRoot, env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean).some((d) => f.startsWith(real(d).toLowerCase() + path.sep));
    }
    for (const p of [file, path.dirname(file)]) {
      const st = fs.statSync(p);
      if (st.uid !== 0 || (st.mode & 0o022) !== 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** A tool file as the fingerprint sees it: its real absolute path, and its content unless a system file. */
function identity(file, rootReal, env) {
  const r = real(file);
  if (inside(rootReal, r)) return [path.relative(rootReal, r), fileDigest(r)];
  return [r, systemOwned(r, env) ? "system" : fileDigest(r)];
}

// ---- how the repo runs ---------------------------------------------------------------------

const CONFIG_NAME = /^(?:package\.json|\.npmrc|\.yarnrc(?:\..+)?|\.pnpmfile\..+|pnpmfile\..+|\.nvmrc|\.node-version|\.tool-versions|pyproject\.toml|setup\.cfg|setup\.py|tox\.ini|pytest\.ini|conftest\.py|jest\.config\..+|vitest\.config\..+|vitest\.workspace\..+|vite\.config\..+|\.mocharc(?:\..+)?|karma\.conf(?:\..+)?|tsconfig(?:\..+)?\.json|Cargo\.toml|build\.rs|go\.mod|go\.work|\.envrc|\.env(?:\..+)?|babel\.config\..+|\.babelrc(?:\..+)?|pom\.xml|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|gradle\.properties|gradlew|gradlew\.bat|mvnw|mvnw\.cmd)$/;
const LOCKFILE = /^(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|go\.sum)$/;
const SKIP_DIR = new Set(["node_modules", ".git", "target", "dist", "build", "out", "venv", ".venv", "__pycache__", ".tox", "vendor", "coverage", ".next", ".nuxt", ".gradle", ".mypy_cache", ".pytest_cache"]);

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Every conftest.py under `root` (what pytest loads), skipping dependency and build folders. */
function conftests(root) {
  const out = [];
  let seen = 0;
  const walk = (dir, depth) => {
    if (depth > 8 || seen > 20000) return;
    for (const e of listDir(dir)) {
      seen++;
      if (e.isDirectory() && !SKIP_DIR.has(e.name)) walk(path.join(dir, e.name), depth + 1);
      else if (e.isFile() && e.name === "conftest.py") out.push(path.join(dir, e.name));
    }
  };
  walk(root, 0);
  return out;
}

/** The folders a package.json's scripts reach: `cd x`, `--prefix x`, `-C x`, `-w x` / `--workspace x`. */
function reachedDirs(pkgFile, base) {
  let scripts = {};
  try {
    scripts = JSON.parse(fs.readFileSync(pkgFile, "utf8")).scripts ?? {};
  } catch {}
  const dirs = new Set();
  for (const body of Object.values(scripts)) {
    if (typeof body !== "string") continue;
    for (const m of body.matchAll(/(?:\bcd|--prefix|-C|--workspace|-w|--cwd)[ =]+["']?([\w./@~-]+)/g)) {
      if (!m[1].startsWith("/") && !m[1].startsWith("~") && !m[1].includes("..")) dirs.add(path.resolve(base, m[1]));
    }
  }
  return [...dirs];
}

/**
 * A digest of everything that configures how the repo's code runs (see the header). Test and source files are not in it.
 * @param {string} rootReal  the repo's real path
 * @param {string[]} cwds    the folders the plan runs in
 */
export function howItRuns(rootReal, cwds = []) {
  const dirs = new Set([rootReal, ...cwds.map(real)]);
  const queue = [...dirs];
  const parts = {};
  const doneDir = new Set();
  while (queue.length) {
    const d = queue.shift();
    if (doneDir.has(d) || !inside(rootReal, d)) continue;
    doneDir.add(d);
    for (const e of listDir(d)) {
      if (!e.isFile() && !e.isSymbolicLink()) continue;
      const rel = path.relative(rootReal, path.join(d, e.name)).split(path.sep).join("/");
      if (CONFIG_NAME.test(e.name)) {
        parts[rel] = fileDigest(path.join(d, e.name));
        if (e.name === "package.json") for (const x of reachedDirs(path.join(d, e.name), d)) queue.push(real(x));
      } else if (LOCKFILE.test(e.name)) parts[rel] = "lockfile-present"; // the name only: a dependency bump is not a change in how it runs
    }
  }
  for (const f of conftests(rootReal)) parts[path.relative(rootReal, f).split(path.sep).join("/")] = fileDigest(f);
  return sha(JSON.stringify(Object.entries(parts).sort(([a], [b]) => (a < b ? -1 : 1))));
}

// ---- commands -------------------------------------------------------------------------------

// Parse-only checks that run none of the repo's code: their file arguments change with every diff.
const parseOnly = (c) => (c.tool === "node" && c.args[0] === "--check") || (c.tool === "python" && c.args[0] === "-m" && c.args[1] === "py_compile");
const PM = new Set(["npm", "yarn", "pnpm", "bun"]);

/** The package.json scripts a package-manager command runs: name, pre<name>, post<name>. */
function scriptsUsed(c, cwd) {
  if (!PM.has(c.tool)) return null;
  const a = c.args.filter((x) => !String(x).startsWith("-"));
  const name = a[0] === "run" || a[0] === "run-script" ? a[1] : a[0];
  if (!name) return null;
  let scripts = {};
  try {
    scripts = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")).scripts ?? {};
  } catch {}
  const pick = (n) => (typeof scripts[n] === "string" ? scripts[n] : null);
  return { name, body: pick(name), pre: pick(`pre${name}`), post: pick(`post${name}`) };
}

/** The tool's executable files as the user's PATH resolves them: absolute and real, never a bare name. */
function resolvedFiles(c, cwd, resolved, env) {
  const files = [];
  if (c.wrapper === "gradle") {
    for (const f of ["gradlew", "gradlew.bat", "gradle/wrapper/gradle-wrapper.jar", "gradle/wrapper/gradle-wrapper.properties"]) files.push(path.join(cwd, f));
  }
  if (resolved?.cmd) {
    const cmd = path.isAbsolute(resolved.cmd) ? resolved.cmd : (findOnPath(resolved.cmd, { env }) ?? resolved.cmd);
    files.push(cmd, ...(resolved.prefix ?? []).filter((p) => typeof p === "string" && !p.startsWith("-") && path.isAbsolute(p)));
  }
  return files;
}

/**
 * The fingerprint of one command.
 * @param {{ tool: string, args: string[], wrapper?: string }} c
 * @param {{ cwd: string, root?: string, env?: object, resolve?: Function, how?: string }} o  `how`: howItRuns() when the caller has it
 */
export function commandFingerprint(c, { cwd, root, env = process.env, resolve = resolveTool, how } = {}) {
  const rootReal = real(root ?? cwd);
  const resolved = c.wrapper ? null : resolve(c.tool, { env });
  const parts = { tool: c.tool, args: c.args, cwd: path.relative(rootReal, real(cwd)) || ".", scripts: scriptsUsed(c, cwd), how: how ?? howItRuns(rootReal, [cwd]) };
  parts.files = {};
  for (const f of resolvedFiles(c, cwd, resolved, env)) {
    const [k, v] = identity(f, rootReal, env);
    parts.files[k] = v;
  }
  for (const a of c.args) {
    const s = String(a);
    if (s.startsWith("-") || path.isAbsolute(s) || s.includes("..")) continue;
    const f = path.join(cwd, s);
    if (/[\\/]/.test(s) || /\.(m?js|cjs|py|rb|sh)$/.test(s)) if (fs.existsSync(f)) parts.files[s] = fileDigest(f);
  }
  return sha(JSON.stringify(parts));
}

/** Fingerprint a repo-shipped file set (mutation tools): a name and the files whose content decides what runs. */
export function filesFingerprint(name, files, { root, env = process.env }) {
  const rootReal = real(root);
  const parts = { name, files: {}, how: howItRuns(rootReal, [rootReal]) };
  for (const f of files) {
    const [k, v] = identity(f, rootReal, env);
    parts.files[k] = v;
  }
  return sha(JSON.stringify(parts));
}

// ---- the record --------------------------------------------------------------------------------

function readTrusted({ env }) {
  try {
    const v = JSON.parse(fs.readFileSync(trustFilePath({ env }), "utf8"));
    // Unsigned, or signed by another key or purpose: it trusts nothing.
    if (!verifySealed(v, SEAL_PURPOSE.repoTrust, { root: adRoot({ env }) })) return {};
    return v.repos && typeof v.repos === "object" ? v.repos : {};
  } catch {
    return {};
  }
}

const repoKey = (root) => {
  const r = real(root);
  return process.platform === "win32" ? r.toLowerCase() : r;
};

/**
 * What a plan would run, and whether the user trusted it.
 * @returns {{ root: string, items: { shown: string, fp: string, trusted: boolean }[], hash: string, trusted: boolean, nothing: boolean }}
 */
export function repoTrust(plan, cwd, { env = process.env, resolve = resolveTool } = {}) {
  const root = path.resolve(cwd);
  const known = new Set(readTrusted({ env })[repoKey(root)]?.fps ?? []);
  const items = [];
  const seen = new Set();
  const techniques = plan?.techniques ?? [];
  const how = techniques.some((t) => (t.commands ?? []).some((c) => !parseOnly(c))) ? howItRuns(real(root), techniques.map((t) => t.cwd ?? root)) : null;
  for (const t of techniques) {
    for (const c of t.commands ?? []) {
      if (parseOnly(c)) continue;
      const fp = commandFingerprint(c, { cwd: t.cwd ?? root, root, env, resolve, how });
      if (seen.has(fp)) continue;
      seen.add(fp);
      items.push({ shown: scrubCommand([c.tool, ...c.args]), fp, trusted: known.has(fp) });
    }
  }
  const hash = sha(items.map((i) => i.fp).sort().join("\n")).slice(0, 12);
  return { root, items, hash, trusted: items.every((i) => i.trusted), nothing: items.length === 0 };
}

/** A single fingerprint (mutation tool) judged the same way. */
export function fingerprintTrusted(root, fp, { env = process.env } = {}) {
  return (readTrusted({ env })[repoKey(root)]?.fps ?? []).includes(fp);
}

/** Record these fingerprints as trusted for the repo, sealed (the user-only caller has already confirmed). */
export function grantFingerprints(root, fps, { env = process.env, now = Date.now() } = {}) {
  const repos = readTrusted({ env });
  const key = repoKey(root);
  // A fingerprint of an older configuration is dropped along with the rest when this list is full; the newest stay.
  const merged = [...new Set([...(repos[key]?.fps ?? []), ...fps])].slice(-MAX_FPS);
  repos[key] = { at: now, fps: merged };
  const rec = sealRecord({ format: STATE_FORMAT, repos }, SEAL_PURPOSE.repoTrust, { root: adRoot({ env }) });
  writePrivate(trustFilePath({ env }), JSON.stringify(rec, null, 2) + "\n");
}

export const grantRepoTrust = (trust, opts = {}) => grantFingerprints(trust.root, trust.items.map((i) => i.fp), opts);

/** The commands the user is being asked about, as lines. */
export const untrustedLines = (trust) => trust.items.filter((i) => !i.trusted).map((i) => `  ${i.shown}`);

/** The text a refused tool call returns. `userCommand`: how the user runs the trust command in their own terminal. */
export function refusalText(trust, { tool = "verify_run", userCommand = productCommand("verify trust-repo") } = {}) {
  const lines = untrustedLines(trust).slice(0, 8);
  return [
    `refused: ${tool} ran nothing. How this repo runs its own commands has not been trusted yet (first run per repo, and again when how the repo runs changes: its package.json, scripts, tool or run configuration). They run the repo's own code under your account:`,
    ...lines,
    `Ask the user to review them and run \`${userCommand} --cwd ${JSON.stringify(trust.root)}\` in their own terminal (the dialog code). A pass is only as trustworthy as the repo's own tests.`,
  ].join("\n");
}
