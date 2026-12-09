// The first-run trust gate for how a repo runs its own commands.
//
// verify runs the repo's tests: `npm test` runs whatever package.json says, `node_modules/.bin/stryker` is a file
// the repo ships. That is the repo's code under the user's account, so before verify runs it the user says yes, in
// their own terminal, for how this repo runs:
//
//   repoTrust(plan, cwd, { env })     what would run, its fingerprints, and whether each is trusted
//   grantFingerprints(root, fps, { proof })  record them, sealed (the CLI's `verify trust-repo`; the proof comes from the user-only gate)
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
import { safeGit } from "./git-safe.mjs";
import { SEAL_PURPOSE, ensureSealKey, sealRecord, verifySealed } from "../security/user-seal.mjs";
import { isUserOnlyProof } from "../security/user-proof.mjs";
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

// Matched against the repo-relative path (with "/"): run configuration, wherever it sits in the repository.
const CONFIG_PATH = /(?:^|\/)(?:package\.json|\.npmrc|\.yarnrc(?:\..+)?|\.pnpmfile\..+|pnpmfile\..+|\.pnp\.c?js|\.nvmrc|\.node-version|\.tool-versions|pyproject\.toml|setup\.cfg|setup\.py|noxfile\.py|tox\.ini|pytest\.ini|conftest\.py|jest\.config\..+|vitest\.config\..+|vitest\.workspace\..+|vite\.config\..+|\.mocharc(?:\..+)?|karma\.conf(?:\..+)?|ava\.config\..+|playwright\.config\..+|cypress\.config\..+|cypress\.json|tsconfig(?:\..+)?\.json|Cargo\.toml|build\.rs|rust-toolchain(?:\.toml)?|go\.mod|go\.work|deno\.jsonc?|bunfig\.toml|(?:GNU|G|g|m|M)?[Mm]akefile|\.envrc|\.env(?:\..+)?|babel\.config\..+|\.babelrc(?:\..+)?|pom\.xml|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|gradle\.properties|gradlew|gradlew\.bat|mvnw|mvnw\.cmd)$|(?:^|\/)\.cargo\/config(?:\.toml)?$|(?:^|\/)\.yarn\/releases\/[^/]+$/;
const LOCKFILE = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|go\.sum)$/;
// Never entered: dependency folders, git's own, virtualenvs. (Build output folders are not skipped: a build/ or dist/ in
// the repo may hold tracked configuration, and git's file lists already leave out what is ignored.)
const SKIP_SEG = /(?:^|\/)(?:node_modules|\.git|venv|\.venv|virtualenv|site-packages)\//;
const MAX_CANDIDATES = 400000;

/** package.json as the fingerprint sees it: only what changes HOW it runs, not the dependency maps. */
const PKG_KEYS = ["scripts", "bin", "type", "imports", "exports", "workspaces", "packageManager", "config", "engines", "main"];
function packageDigest(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return "missing";
  }
  try {
    const j = JSON.parse(text);
    return sha(JSON.stringify(PKG_KEYS.map((k) => [k, j?.[k] ?? null])));
  } catch {
    return sha(text); // unparseable: the whole file
  }
}

/** go.mod as the fingerprint sees it: the go and toolchain lines and `replace` directives that point at local paths. */
function goModDigest(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return "missing";
  }
  const keep = [];
  let inReplace = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    if (!line) continue;
    if (/^(?:go|toolchain)\s/.test(line)) keep.push(line);
    else if (/^replace\s*\($/.test(line)) inReplace = true;
    else if (inReplace && line === ")") inReplace = false;
    else {
      const body = inReplace ? line : /^replace\s+(.*)$/.exec(line)?.[1];
      if (body && /=>\s*(?:\.{1,2}\/|\/|[A-Za-z]:[\\/])/.test(body)) keep.push(`replace ${body}`);
    }
  }
  return sha(keep.join("\n"));
}

/** What a run-configuration file contributes: its content, or for package.json and go.mod only the part that decides how it runs. */
function configDigest(file) {
  const base = path.basename(file);
  if (base === "package.json") return packageDigest(file);
  if (base === "go.mod") return goModDigest(file);
  return fileDigest(file);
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

/** Every file of the repository that could be configuration: tracked, and untracked but not ignored (git, through git-safe). */
function candidateFiles(rootReal, env) {
  try {
    const git = safeGit(rootReal, env);
    const out = [];
    for (const args of [["ls-files", "-z"], ["ls-files", "-z", "-o", "--exclude-standard"]]) {
      out.push(...git(args, { maxBuffer: 256 * 1024 * 1024, timeout: 20000 }).split("\0").filter(Boolean));
    }
    return { files: [...new Set(out)].sort(), via: "git" };
  } catch {
    return null;
  }
}

/** Without git (not a repository): a bounded walk. The caller hashes the cap into the fingerprint when it is hit. */
function walkFiles(rootReal) {
  const files = [];
  let capped = false;
  const walk = (dir, depth) => {
    if (depth > 16 || files.length > 100000) {
      capped = true;
      return;
    }
    for (const e of listDir(dir)) {
      const full = path.join(dir, e.name);
      const rel = path.relative(rootReal, full).split(path.sep).join("/");
      if (e.isDirectory()) {
        if (!SKIP_SEG.test(`${rel}/`)) walk(full, depth + 1);
      } else files.push(rel);
    }
  };
  walk(rootReal, 0);
  return { files: files.sort(), via: "walk", capped };
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * A digest of everything that configures how the repo's code runs (see the header), over the whole repository (the same
 * whichever part of it a plan runs in): the run configuration files wherever they are (tracked, or untracked and not
 * ignored), the lockfile names, and the file `yarnPath` in .yarnrc.yml names. Dependency folders and virtualenvs are
 * never entered. Test and source files are not in it. A list that hit a cap says so in the digest, so it changes.
 * @param {string} rootReal  the repo's real path
 */
export function howItRuns(rootReal, { env = process.env } = {}) {
  const parts = {};
  const listed = candidateFiles(rootReal, env) ?? walkFiles(rootReal);
  if (listed.files.length > MAX_CANDIDATES || listed.capped) parts["(cap)"] = `capped:${listed.files.length}`;
  parts["(via)"] = listed.via;
  const reached = new Set();
  for (const rel of listed.files.slice(0, MAX_CANDIDATES)) {
    if (SKIP_SEG.test(rel)) continue;
    const full = path.join(rootReal, rel);
    if (CONFIG_PATH.test(rel)) {
      parts[rel] = configDigest(full);
      const base = path.basename(rel);
      if (base === "package.json") for (const x of reachedDirs(full, path.dirname(full))) reached.add(real(x));
      if (/^\.yarnrc\.yml$/.test(base)) {
        // yarnPath names a file the repo runs as its package manager: it counts even outside the lists above.
        let text = "";
        try {
          text = fs.readFileSync(full, "utf8");
        } catch {}
        const m = /^yarnPath:\s*["']?([^"'\r\n#]+?)["']?\s*(?:#.*)?$/m.exec(text);
        if (m) {
          const target = path.resolve(path.dirname(full), m[1]);
          if (inside(rootReal, target)) parts[`yarnPath:${path.relative(rootReal, target).split(path.sep).join("/")}`] = fileDigest(target);
        }
      }
    } else if (LOCKFILE.test(rel)) parts[rel] = "lockfile-present"; // the name only: a dependency bump is not a change in how it runs
  }
  // A package.json that a script reaches inside a folder the lists don't show (an ignored workspace).
  for (const d of reached) {
    const f = path.join(d, "package.json");
    if (inside(rootReal, d)) {
      const rel = path.relative(rootReal, f).split(path.sep).join("/");
      if (!(rel in parts) && fs.existsSync(f)) parts[rel] = configDigest(f);
    }
  }
  const digest = sha(JSON.stringify(Object.entries(parts).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))));
  return digest;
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
  const parts = { tool: c.tool, args: c.args, cwd: path.relative(rootReal, real(cwd)) || ".", scripts: scriptsUsed(c, cwd), how: how ?? howItRuns(rootReal, { env }) };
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
  const parts = { name, files: {}, how: howItRuns(rootReal, { env }) };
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
  const how = techniques.some((t) => (t.commands ?? []).some((c) => !parseOnly(c))) ? howItRuns(real(root), { env }) : null;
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

/**
 * Record these fingerprints as trusted for the repo, sealed. `proof`: what userOnlyConfirm (security/user-only.mjs) issued after the refusals and
 * the dialog code; a grant takes one, as `setVerifySetting`'s loosening does, and throws without it.
 */
export function grantFingerprints(root, fps, { env = process.env, now = Date.now(), proof } = {}) {
  if (!isUserOnlyProof(proof)) throw new Error("trusting a repo's commands is the user's decision: it needs the user-only gate's proof (run `verify trust-repo` in your own terminal)");
  const repos = readTrusted({ env });
  const key = repoKey(root);
  // A fingerprint of an older configuration is dropped along with the rest when this list is full; the newest stay.
  const merged = [...new Set([...(repos[key]?.fps ?? []), ...fps])].slice(-MAX_FPS);
  repos[key] = { at: now, fps: merged };
  // (The user-only caller has passed the gate and the dialog code: it may make the signing key; sealRecord itself never does.)
  ensureSealKey(adRoot({ env }));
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
