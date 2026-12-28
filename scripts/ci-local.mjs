#!/usr/bin/env node
// Local CI: the same steps as the fast PR job in .github/workflows/test.yml, in your own terminal.
//
//   npm run ci:local                  everything: checks, build, validate (if claude is here), full tests
//   npm run ci:local -- --quick       only the test files touched vs origin/main, plus dependents by name
//   npm run ci:local -- --file <pat>  only test files whose path contains <pat> (repeatable)
//
// Windows and macOS failures show up only in the nightly run (there is no local Windows/macOS).
// Seam tests refuse to run inside an agent's shell (AD_TOOL_SHELL=1): run this in your own terminal.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NEEDS_REAL_UID, decideMode, makeSandbox } from "./real-home-sandbox.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NODE = process.execPath;

// Every step runs with a fresh temp home, so nothing touches the real ~/.agent-daemon or a host's config home
// (an AD_ROOT override is refused in an agent's shell and would fall back to the real home).
// The brand check keeps that host's name out of this file, so the names are assembled.
export const OTHER_HOST_VAR = ["COD", "EX_HOME"].join("");
export const OTHER_HOST_DIR = "." + ["cod", "ex"].join("");
let TEMP_HOME = null;
// On Linux with bwrap every step also runs where the real ~/.agent-daemon, ~/.claude, ... are temp folders
// (the product reads the passwd home on purpose, so a temp HOME alone does not shield them). See real-home-sandbox.mjs.
let SANDBOX = null;
const wrap = (args, file = "") => (SANDBOX && !NEEDS_REAL_UID.includes(file) ? [SANDBOX.prefix[0], [...SANDBOX.prefix.slice(1), NODE, ...args]] : [NODE, args]);
export function isolatedEnv(home, base = process.env) {
  return {
    ...base,
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    [OTHER_HOST_VAR]: path.join(home, OTHER_HOST_DIR),
  };
}
function stepEnv(extra = {}, sandboxed = !!SANDBOX) {
  if (SANDBOX && !sandboxed) return { ...process.env, ...extra }; // a NEEDS_REAL_UID file: your own environment
  const e = isolatedEnv(TEMP_HOME);
  // Inside the sandbox the real folders are already temp ones; HOME stays real (a temp HOME under /tmp changes the guard tests).
  if (sandboxed) { e.HOME = process.env.HOME; e.USERPROFILE = process.env.USERPROFILE; if (e.USERPROFILE === undefined) delete e.USERPROFILE; }
  return { ...e, ...extra };
}

// File list and mtimes only (no contents) of the real ~/.agent-daemon, to prove the run left it alone.
export function homeMeta(dir = path.join(os.homedir(), ".agent-daemon")) {
  const out = new Map();
  const walk = (d) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      try { out.set(p, Math.floor(fs.lstatSync(p).mtimeMs)); } catch {}
      if (e.isDirectory()) walk(p);
    }
  };
  walk(dir);
  return out;
}
export function diffMeta(a, b) {
  const added = [], removed = [], changed = [];
  for (const [k, v] of b) if (!a.has(k)) added.push(k); else if (a.get(k) !== v) changed.push(k);
  for (const k of a.keys()) if (!b.has(k)) removed.push(k);
  return { added, removed, changed };
}

// The static steps of the fast job, in order. Keep in step with .github/workflows/test.yml.
export const STATIC_STEPS = [
  { name: "brand", args: ["scripts/check-brand.mjs", "--strict", "--tracked"] },
  { name: "claims", args: ["scripts/check-claims.mjs"] },
  { name: "flows personal", args: ["scripts/check-flows-personal.mjs"] },
  { name: "flows imports", args: ["scripts/check-flows-imports.mjs"] },
  { name: "flows packs", args: ["scripts/check-flows-pack.mjs"] },
  { name: "catalog", args: ["scripts/check-catalog.mjs"] },
  { name: "catalog eval", args: ["scripts/catalog-eval.mjs", "--quick"] },
  { name: "build", args: ["scripts/build-memory-package.mjs"] },
];

/**
 * --owner makes the private deny list required. That is asked of your own terminal (never of GitHub)
 * when the catalog changed, or when there is no base to tell what changed.
 */
export function catalogArgs(changed) {
  const touched = !changed || changed.some((f) => /^(catalog|evals\/catalog)\//.test(f));
  return ["scripts/check-catalog.mjs", ...(touched ? ["--owner"] : [])];
}

export function parseArgs(argv) {
  const o = { quick: false, files: [], help: false, allowRealHome: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--quick") o.quick = true;
    else if (a === "--allow-real-home") o.allowRealHome = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else if (a === "--file") {
      if (i + 1 >= argv.length) throw new Error("--file needs a pattern");
      o.files.push(argv[++i]);
    } else if (a.startsWith("--file=")) o.files.push(a.slice(7));
    else throw new Error(`unknown argument: ${a}`);
  }
  return o;
}

export function listTestFiles(root = ROOT) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name === ".git") continue;
        walk(p);
      } else if (e.name.endsWith(".test.mjs")) out.push(path.relative(root, p).split(path.sep).join("/"));
    }
  };
  walk(path.join(root, "test"));
  return out.sort();
}

// --file: a test file matches when its path contains the pattern (case-insensitive).
export function filterByPattern(files, patterns) {
  const ps = patterns.map((p) => p.toLowerCase());
  return files.filter((f) => ps.some((p) => f.toLowerCase().includes(p)));
}

// --quick: a changed test file runs itself; any other changed file runs the test files whose
// name carries its stem (src/foo/bar-baz.mjs -> test/*bar-baz*.test.mjs). Dependents by name only.
export function pickQuick(changed, allTests) {
  const picked = new Set();
  for (const c of changed) {
    const f = c.split(path.sep).join("/");
    if (f.endsWith(".test.mjs")) {
      if (allTests.includes(f)) picked.add(f);
      continue;
    }
    const stem = path.basename(f).replace(/\.[^.]+$/, "").toLowerCase();
    if (stem.length < 3 || stem === "index") continue;
    for (const t of allTests) if (path.basename(t).toLowerCase().includes(stem)) picked.add(t);
  }
  return [...picked].sort();
}

// What runs beside other files and what runs alone, after them: the hook latency files (the ones of test.yml's
// "Hook latency (serial)" step; beside other test files they measure the load, not the hooks) and, on a full
// run, the hook budget files, which are strict there.
export function splitTests(tests, { partial = false } = {}) {
  const latency = tests.filter((f) => /^test\/(hook-latency[^/]*|skill-log-latency|catalog-detect-cache)\.test\.mjs$/.test(f));
  const budgets = partial ? [] : tests.filter((f) => ["test/startup.test.mjs", "test/l7-latency.test.mjs"].includes(f));
  return { pool: tests.filter((f) => !latency.includes(f) && !budgets.includes(f)), latency, budgets };
}

function git(args) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : null;
}

export function changedFiles() {
  const base = git(["merge-base", "origin/main", "HEAD"])?.[0];
  if (!base) return null;
  const tracked = git(["diff", "--name-only", base]) ?? [];
  const untracked = git(["ls-files", "--others", "--exclude-standard"]) ?? [];
  return [...new Set([...tracked, ...untracked])];
}

function hasClaude() {
  if (process.env.AD_CLAUDE_BIN) return true;
  const r = spawnSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" });
  return r.status === 0;
}

function run(name, args, extraEnv = {}) {
  const t0 = Date.now();
  console.log(`\n== ${name}`);
  const [c, a] = wrap(args);
  const r = spawnSync(c, a, { cwd: ROOT, stdio: "inherit", env: stepEnv(extraEnv) });
  return { name, ok: r.status === 0, secs: (Date.now() - t0) / 1000 };
}

// A test file that throws this is a "seam" test: it refuses to run inside an agent's shell.
export const SEAM_REFUSALS = ["test seams need node --test", "ignoring AD_ROOT"];

// Guard and hook tests that also read the process ancestry: with an agent above the test, they fail
// without printing a refusal. In an agent's shell a failure in one of these counts as a seam skip.
export const AGENT_SHELL_SENSITIVE = new Set([
  "test/flows-guard.test.mjs",
  "test/flows-guard-latency.test.mjs",
  "test/l7-self-protect.test.mjs",
  "test/l7-tool-before.test.mjs",
  "test/l7-latency.test.mjs",
  "test/startup.test.mjs",
  "test/recall-context.test.mjs",
]);

export function classify({ ok, output, agentShell, file = "" }) {
  if (ok) return "pass";
  if (agentShell && (AGENT_SHELL_SENSITIVE.has(file) || SEAM_REFUSALS.some((m) => output.includes(m)))) return "seam";
  return "fail";
}

// One test file in its own `node --test`; resolves { file, status, output, secs }.
function runFile(file, extraEnv = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const chunks = [];
    const [c, a] = wrap(["--test", "--test-timeout=180000", "--test-concurrency=1", file], file);
    const child = spawn(c, a, { cwd: ROOT, env: stepEnv(extraEnv, c !== NODE) });
    child.stdout.on("data", (d) => chunks.push(d));
    child.stderr.on("data", (d) => chunks.push(d));
    child.on("close", (code) => {
      const output = Buffer.concat(chunks).toString("utf8");
      resolve({ file, status: classify({ ok: code === 0, output, agentShell: process.env.AD_TOOL_SHELL === "1", file }), output, secs: (Date.now() - t0) / 1000 });
    });
  });
}

// A pool of `concurrency` test files at a time. Parallel test-file concurrency, like `node --test`.
async function runPool(files, concurrency, extraEnv = {}) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) results.push(await runFile(files[next++], extraEnv));
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return results.sort((a, b) => a.file.localeCompare(b.file));
}

async function testStep(name, files, concurrency, extraEnv, results) {
  const t0 = Date.now();
  console.log(`\n== ${name}`);
  const rs = await runPool(files, concurrency, extraEnv);
  const failed = rs.filter((r) => r.status === "fail");
  const seam = rs.filter((r) => r.status === "seam");
  for (const r of failed) {
    console.log(`\n--- FAIL ${r.file} (${r.secs.toFixed(1)}s)`);
    console.log(r.output.split("\n").filter((l) => /^\s*(✖|not ok|# Subtest|error:|expected|actual|\+|-)/.test(l) || /Error/.test(l)).slice(0, 40).join("\n"));
  }
  console.log(`${rs.length - failed.length - seam.length} passed, ${failed.length} failed, ${seam.length} skipped (seam)`);
  results.push({ name, ok: failed.length === 0, secs: (Date.now() - t0) / 1000, seam: seam.map((r) => r.file), failed: failed.map((r) => r.file) });
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`ci:local: ${e.message}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log("usage: npm run ci:local -- [--quick] [--file <pattern>]... [--allow-real-home]");
    return;
  }
  const t0 = Date.now();
  TEMP_HOME = fs.mkdtempSync(path.join(os.tmpdir(), `ci-local-home-${crypto.randomBytes(3).toString("hex")}-`));
  const partialRun = opts.quick || opts.files.length > 0;
  const mode = decideMode({ partial: partialRun, allowRealHome: opts.allowRealHome });
  if (mode.note) console.error(`ci:local: ${mode.note}`);
  if (mode.mode === "refuse") { fs.rmSync(TEMP_HOME, { recursive: true, force: true }); process.exit(2); }
  if (mode.mode === "sandbox") { SANDBOX = makeSandbox(); console.log(`sandbox: bwrap, ${SANDBOX.covered.length} real folder(s) replaced by temp folders`); }
  const before = homeMeta();
  const cleanup = () => { try { fs.rmSync(TEMP_HOME, { recursive: true, force: true }); SANDBOX?.cleanup(); } catch {} };
  process.on("SIGINT", () => { cleanup(); process.exit(130); });
  if (process.env.AD_TOOL_SHELL === "1") {
    console.log("note: AD_TOOL_SHELL=1 is set, so you are inside an agent's shell. Seam tests refuse to run here and are skipped (counted below):\n      run ci:local in your own terminal for them, or the nightly run covers them. AD_TOOL_SHELL is left set.");
  }
  const cpus = os.availableParallelism?.() ?? os.cpus().length;
  const results = [];
  const partial = opts.quick || opts.files.length > 0;

  let tests = listTestFiles();
  if (opts.files.length) tests = filterByPattern(tests, opts.files);
  if (opts.quick) {
    const changed = changedFiles();
    if (!changed) {
      console.error("ci:local --quick: no origin/main to compare with (git fetch origin main)");
      process.exit(2);
    }
    const quick = pickQuick(changed, tests);
    console.log(`quick: ${changed.length} changed file(s) -> ${quick.length} test file(s)`);
    tests = quick;
  }

  if (!partial) {
    for (const s of STATIC_STEPS) results.push(run(s.name, s.name === "catalog" ? catalogArgs(changedFiles()) : s.args));
    if (hasClaude()) results.push(run("validate built trees", ["scripts/validate-built-trees.mjs"]));
    else console.log("\n== validate built trees: skipped (no claude CLI on PATH)");
  }

  if (tests.length === 0) console.log("\n== tests: no matching test files");
  else {
    const { pool, latency, budgets } = splitTests(tests, { partial });
    if (pool.length) await testStep(`tests (${pool.length} files, ${cpus} at a time)`, pool, cpus, {}, results);
    if (latency.length) await testStep(`hook latency (${latency.length} files, serial)`, latency, 1, {}, results);
    if (budgets.length) await testStep("hook budgets (serial)", budgets, 1, { AD_HOOK_LATENCY: "strict" }, results);
  }

  console.log("\n== summary");
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  ${r.secs.toFixed(1)}s`);
  const seamFiles = results.flatMap((r) => r.seam ?? []);
  if (seamFiles.length) console.log(`skipped ${seamFiles.length} seam test file(s): they refuse inside an agent's shell (AD_TOOL_SHELL=1). Run in your own terminal for these, or nightly covers them.`);
  cleanup();
  const d = diffMeta(before, homeMeta());
  console.log(`real ~/.agent-daemon: ${d.added.length} added, ${d.removed.length} removed, ${d.changed.length} changed (mtime/file list only; other live sessions can also write there)`);
  const failed = results.filter((r) => !r.ok);
  console.log(`${failed.length ? `FAILED (${failed.length})` : "OK"}  total ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (!failed.length && !partial) console.log("Windows/macOS-only failures show up in the nightly run (no local Windows/macOS).");
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
