// What a project is made of, read from its files only (no network, no installs):
// manifests, lockfiles, test configs, CI files and package scripts, for JS/TS, Python,
// Go, Rust and Java/Kotlin (Maven, Gradle). A monorepo's packages (JS workspaces, Go
// modules, Cargo workspace crates, Maven modules, Gradle subprojects) are listed, and the
// git diff says which it touches.
//
//   detectProject(cwd, { changed })  ->  { root, stacks, unsupported, monorepo, ci, changed }
//
// A stack is one folder that can be verified on its own (the root, or a package).

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { resolveGit, resolvedArgv } from "../safe-spawn.mjs";
import { safeGitInvocation } from "./git-safe.mjs";
import { nativeStacks } from "./detect-native.mjs";

export { isGoTestFile, isRustTestFile, isJvmTestFile } from "./detect-native.mjs";

const SKIP_DIRS = new Set(["node_modules", ".git", ".venv", "venv", "env", "__pycache__", "dist", "build", "coverage", ".tox", ".next", ".turbo", "target", ".mypy_cache", ".pytest_cache", "vendor", "testdata"]);
const NPM_DEFAULT_TEST = /no test specified/;

// Stacks this part can't verify yet: named in the summary, never run.
export const UNSUPPORTED_MARKERS = [
  ["Gemfile", "Ruby"],
  ["composer.json", "PHP"],
  ["mix.exs", "Elixir"],
  ["Package.swift", "Swift"],
];
const UNSUPPORTED_EXT = [[/\.(csproj|sln|fsproj)$/i, "C#"]];

const CI_FILES = [".gitlab-ci.yml", ".travis.yml", "azure-pipelines.yml", "Jenkinsfile", ".circleci/config.yml", "bitbucket-pipelines.yml"];

const readText = (f) => {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return null;
  }
};
const readJson = (f) => {
  const t = readText(f);
  if (t == null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};
const exists = (f) => fs.existsSync(f);
const toPosix = (p) => p.split(path.sep).join("/");

/** Every file under dir (relative, "/"), skipping dependency and build folders; bounded. */
export function listFiles(dir, { max = 5000, maxDepth = 8 } = {}) {
  const out = [];
  const walk = (d, rel, depth) => {
    if (out.length >= max || depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= max) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) walk(path.join(d, e.name), r, depth + 1);
      } else if (e.isFile()) out.push(r);
    }
  };
  walk(dir, "", 0);
  return out;
}

export const isJsTestFile = (f) => /(^|\/)__tests__\/.+\.[cm]?[jt]sx?$/.test(f) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(f) || /(^|\/)tests?\/.+\.[cm]?[jt]s$/.test(f);
export const isPyTestFile = (f) => /(^|\/)test_[^/]*\.py$/.test(f) || /_test\.py$/.test(f);

function jsRunner(pkg, files, dir) {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const script = String(pkg.scripts?.test ?? "");
  if (deps.vitest || /\bvitest\b/.test(script) || files.some((f) => /^vitest\.config\./.test(f))) return "vitest";
  if (deps.jest || /\bjest\b/.test(script) || files.some((f) => /^jest\.config\./.test(f))) return "jest";
  if (deps.mocha || /\bmocha\b/.test(script) || exists(path.join(dir, ".mocharc.json"))) return "mocha";
  if (/node\s+(--[\w-]+(=\S+)?\s+)*--test\b/.test(script)) return "node:test";
  if (files.some((f) => isJsTestFile(f) && /from\s+["']node:test["']/.test(readText(path.join(dir, f)) ?? ""))) return "node:test";
  return null;
}

function jsManager(dir, root) {
  for (const d of [dir, root]) {
    if (exists(path.join(d, "pnpm-lock.yaml"))) return "pnpm";
    if (exists(path.join(d, "yarn.lock"))) return "yarn";
    if (exists(path.join(d, "bun.lockb")) || exists(path.join(d, "bun.lock"))) return "bun";
    if (exists(path.join(d, "package-lock.json"))) return "npm";
  }
  return "npm";
}

function jsStack(dir, root) {
  const pkg = readJson(path.join(dir, "package.json"));
  if (!pkg) return null;
  const files = listFiles(dir);
  const scripts = pkg.scripts ?? {};
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const pick = (...names) => names.find((n) => typeof scripts[n] === "string" && scripts[n].trim());
  const testScript = scripts.test && !NPM_DEFAULT_TEST.test(scripts.test) ? "test" : null;
  const tests = files.filter(isJsTestFile);
  return {
    kind: "js",
    dir: toPosix(path.relative(root, dir)) || ".",
    name: pkg.name ?? path.basename(dir),
    manager: jsManager(dir, root),
    runner: jsRunner(pkg, files, dir),
    typescript: exists(path.join(dir, "tsconfig.json")) || !!deps.typescript,
    scripts: { test: testScript, lint: pick("lint"), typecheck: pick("typecheck", "type-check", "tsc", "check-types"), build: pick("build") },
    testFiles: tests.length,
    hasTests: tests.length > 0 || !!testScript,
  };
}

function pyStack(dir, root) {
  const markers = ["pyproject.toml", "setup.py", "setup.cfg", "requirements.txt", "requirements-dev.txt", "pytest.ini", "tox.ini", "Pipfile"].filter((m) => exists(path.join(dir, m)));
  const files = listFiles(dir);
  const pyFiles = files.filter((f) => f.endsWith(".py"));
  if (!markers.length && !pyFiles.length) return null;
  const blob = markers.map((m) => readText(path.join(dir, m)) ?? "").join("\n");
  const tests = files.filter(isPyTestFile);
  const pytest = markers.includes("pytest.ini") || /\[tool\.pytest|\bpytest\b/.test(blob) || files.some((f) => /(^|\/)conftest\.py$/.test(f));
  return {
    kind: "python",
    dir: toPosix(path.relative(root, dir)) || ".",
    name: path.basename(dir),
    markers,
    runner: tests.length || pytest ? (pytest ? "pytest" : "unittest") : null,
    hasTests: tests.length > 0,
    testFiles: tests.length,
    scripts: {},
  };
}

/** Workspace package folders (npm/yarn workspaces, pnpm-workspace.yaml); simple "dir/*" globs. */
export function workspacePackages(root) {
  const pkg = readJson(path.join(root, "package.json"));
  let globs = Array.isArray(pkg?.workspaces) ? pkg.workspaces : Array.isArray(pkg?.workspaces?.packages) ? pkg.workspaces.packages : [];
  const pnpm = readText(path.join(root, "pnpm-workspace.yaml"));
  if (pnpm) globs = globs.concat([...pnpm.matchAll(/^\s*-\s*["']?([^"'\n#]+?)["']?\s*$/gm)].map((m) => m[1]));
  const dirs = [];
  for (const g of globs) {
    if (g.startsWith("!")) continue;
    const clean = g.replace(/\/\*\*$/, "/*");
    if (clean.endsWith("/*")) {
      const base = path.join(root, clean.slice(0, -2));
      let ents = [];
      try {
        ents = fs.readdirSync(base, { withFileTypes: true });
      } catch {}
      for (const e of ents) if (e.isDirectory() && exists(path.join(base, e.name, "package.json"))) dirs.push(path.join(base, e.name));
    } else if (exists(path.join(root, clean, "package.json"))) dirs.push(path.join(root, clean));
  }
  // A glob that leads outside the repo (../x) names no package of this repo.
  const inside = (d) => {
    const rel = path.relative(root, d);
    return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
  };
  return [...new Set(dirs)].filter(inside).sort();
}

function git(cwd, args) {
  let resolved;
  try {
    resolved = resolveGit();
  } catch {
    return null;
  }
  if (!resolved?.cmd) return null;
  try {
    // No filter, textconv, hook or attributes file from the repo runs (git-safe.mjs).
    const inv = safeGitInvocation(resolved, cwd, process.env, { drop: [] });
    const [cmd, argv] = resolvedArgv(resolved, [...inv.args, ...args]);
    const r = spawnSync(cmd, argv, { cwd, encoding: "utf8", timeout: 10_000, windowsHide: true, shell: false, env: inv.env });
    return r.status === 0 ? r.stdout : null;
  } catch {
    return null;
  }
}

/**
 * The files the working tree changed against HEAD (staged, unstaged, untracked),
 * relative to cwd's own folder (files outside it dropped), "/"-separated; null when cwd isn't
 * a git work tree. Paths come from git itself (--show-prefix), so a short or long spelling
 * of the same folder on Windows can't misplace them.
 * @returns {{files:string[]} | null}
 */
export function gitChanges(cwd) {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]);
  if (top == null) return null;
  const head = git(cwd, ["rev-parse", "--verify", "-q", "HEAD"]);
  const tracked = head ? git(cwd, ["diff", "--name-only", "--no-textconv", "--no-ext-diff", "--diff-filter=ACMR", "HEAD", "--"]) ?? "" : git(cwd, ["diff", "--name-only", "--no-textconv", "--no-ext-diff", "--diff-filter=ACMR", "--cached", "--"]) ?? "";
  const untracked = git(cwd, ["ls-files", "--others", "--exclude-standard", "--full-name"]) ?? "";
  const files = [...new Set(`${tracked}\n${untracked}`.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))].sort();
  const prefix = (git(cwd, ["rev-parse", "--show-prefix"]) ?? "").trim();
  return { files: files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length)) };
}

/**
 * What the change adds to each of these files (relative to cwd): the added lines of a tracked file, all of a
 * new one. null when cwd isn't a git work tree or git gave no answer.
 * @returns {Map<string, string> | null}
 */
export function changedText(cwd, files) {
  if (!files.length) return new Map();
  const head = git(cwd, ["rev-parse", "--verify", "-q", "HEAD"]);
  const fresh = git(cwd, ["ls-files", "--others", "--exclude-standard", "--", "."]);
  const diff = git(cwd, ["diff", "--no-color", "--no-textconv", "--no-ext-diff", "--relative", "--unified=0", "--src-prefix=a/", "--dst-prefix=b/", "--diff-filter=ACMR", head ? "HEAD" : "--cached", "--", "."]);
  if (fresh == null || diff == null) return null;
  const want = new Set(files);
  const out = new Map();
  for (const f of fresh.split(/\r?\n/).filter((x) => want.has(x))) out.set(f, readText(path.join(cwd, f)) ?? "");
  let file = null;
  let left = 0; // added lines still to come in this hunk: a line that looks like a header is then text
  for (const line of diff.split("\n")) {
    if (left > 0 && line.startsWith("+")) {
      left--;
      if (file) out.set(file, `${out.get(file) ?? ""}${line.slice(1)}\n`);
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+\d+(?:,(\d+))? @@/);
    if (hunk) left = hunk[1] === undefined ? 1 : Number(hunk[1]);
    else if (left === 0 && line.startsWith("+++ ")) file = want.has(line.slice(6).trimEnd()) ? line.slice(6).trimEnd() : null;
  }
  return out;
}

/**
 * Detect the project at cwd.
 * @param {string} cwd
 * @param {{changed?: string[]|null}} [opts] changed files relative to cwd ("/"); undefined: read git; null: no diff known
 */
export function detectProject(cwd, opts = {}) {
  const root = path.resolve(cwd);
  let changed = opts.changed;
  if (changed === undefined) {
    const g = gitChanges(root);
    changed = g ? g.files : null;
  }
  const packages = workspacePackages(root);
  const monorepo = packages.length > 0;
  const stacks = [];
  const untouched = [];
  if (monorepo) {
    for (const dir of packages) {
      const rel = toPosix(path.relative(root, dir));
      const touched = changed == null || changed.length === 0 || changed.some((f) => f === rel || f.startsWith(`${rel}/`));
      const s = jsStack(dir, root) ?? pyStack(dir, root);
      if (!s) continue;
      if (touched) stacks.push(s);
      else untouched.push(s);
    }
    // A root-level change outside every package still verifies the root's own scripts.
    const outside = changed?.filter((f) => !packages.some((d) => f.startsWith(`${toPosix(path.relative(root, d))}/`))) ?? [];
    const rootJs = jsStack(root, root);
    if (rootJs && outside.some(isCodePath) && (rootJs.scripts.test || rootJs.scripts.lint || rootJs.scripts.typecheck)) stacks.unshift(rootJs);
  } else {
    const js = jsStack(root, root);
    const py = pyStack(root, root);
    if (js) stacks.push(js);
    if (py && (!js || py.markers.length || py.hasTests)) stacks.push(py);
  }
  // Go, Rust, Java/Kotlin: manifests anywhere in the tree (Go modules, Cargo crates) or at the root (Maven, Gradle).
  const native = nativeStacks(root, changed, listFiles(root));
  stacks.push(...native.stacks);
  untouched.push(...native.untouched);
  const top = fs.readdirSync(root);
  const unsupported = [];
  for (const [file, lang] of UNSUPPORTED_MARKERS) if (top.includes(file) && !unsupported.includes(lang)) unsupported.push(lang);
  for (const [re, lang] of UNSUPPORTED_EXT) if (top.some((f) => re.test(f)) && !unsupported.includes(lang)) unsupported.push(lang);
  const ci = [];
  const wf = path.join(root, ".github", "workflows");
  try {
    for (const f of fs.readdirSync(wf)) if (/\.ya?ml$/.test(f)) ci.push(`.github/workflows/${f}`);
  } catch {}
  for (const f of CI_FILES) if (exists(path.join(root, f))) ci.push(f);
  return { root, stacks, untouched, unsupported, monorepo: monorepo || native.scoped, packages: packages.map((d) => toPosix(path.relative(root, d))), ci, changed };
}

/** A path that holds code (not docs, images or lockfiles). */
export function isCodePath(f) {
  return /\.(c|m)?[jt]sx?$|\.py$|\.(vue|svelte)$|\.(go|rs|java|kt|scala|groovy)$/.test(f);
}
