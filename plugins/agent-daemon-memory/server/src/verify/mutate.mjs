// Mutation testing on the changed lines only, with whatever tool the repo already has.
//
//   js    Stryker        stryker run --mutate <file>:<from>-<to> ..., JSON report
//   py    mutmut         mutmut run (2.x: --paths-to-mutate; 3.x: module globs), then results (--all)
//   rs    cargo-mutants  cargo mutants --in-diff <diff file> --json
//   java  PIT            mvn ...pitest-maven:mutationCoverage / gradle pitest, mutations.xml
//   go    gremlins       gremlins unleash --diff <base> --output <json>
//
// The tool is probed at run time (is it there, which version). Nothing is ever installed:
// a missing tool returns status "not-set-up" with the command that would set it up, for the
// user to OK. Every tool runs in a throwaway worktree (the user's tree gets no reports,
// caches or in-place mutants). Runs are time-boxed and return counts + survivors.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findOnPath, resolveCommand, resolvedArgv, execFileSyncNoShell } from "../safe-spawn.mjs";
import { childEnv } from "./run.mjs";
import { safeGit } from "./git-safe.mjs";
import { filesFingerprint, fingerprintTrusted } from "./repo-trust.mjs";
import { runTimeBoxed, changedFiles, isTestFile, langOf, resolveCommit, throwawayWorktree, linkDeps } from "./trust.mjs";

export const MUTATION_TOOLS = Object.freeze({
  js: { tool: "stryker", setup: "npm install --save-dev @stryker-mutator/core (then `npx stryker init`)" },
  py: { tool: "mutmut", setup: "pip install mutmut" },
  rs: { tool: "cargo-mutants", setup: "cargo install --locked cargo-mutants" },
  java: { tool: "pit", setup: "add the pitest-maven (or gradle-pitest) plugin to the build" },
  go: { tool: "gremlins", setup: "go install github.com/go-gremlins/gremlins/cmd/gremlins@latest" },
});
// Env vars that point at a tool binary (an absolute path; .js/.mjs run with node). Used by
// tests and by setups where the tool lives off PATH.
const OVERRIDE = { stryker: "AD_VERIFY_STRYKER", mutmut: "AD_VERIFY_MUTMUT", "cargo-mutants": "AD_VERIFY_CARGO", gremlins: "AD_VERIFY_GREMLINS", pit: "AD_VERIFY_PIT" };

/** Changed line ranges per non-test source file: { file: [[from, to], ...] }. */
export function parseChangedLines(unifiedDiff) {
  const out = {}; let file = null;
  for (const line of unifiedDiff.split("\n")) {
    const f = /^\+\+\+ (?:b\/)?(.*)$/.exec(line);
    if (f) { file = f[1] === "/dev/null" ? null : f[1].replace(/\t.*$/, ""); continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (h && file) { const start = Number(h[1]), n = h[2] == null ? 1 : Number(h[2]); if (n > 0) (out[file] ??= []).push([start, start + n - 1]); }
  }
  return out;
}

// A runnable form of a tool: an override env var, the repo's own node_modules/.bin, or PATH.
function locate(name, { repo, env }) {
  const ov = OVERRIDE[name];
  if (ov && env[ov]) { const r = resolveCommand(name, { env, overrideVar: ov }); return r.cmd ? r : null; }
  if (name === "stryker" && repo) {
    const bin = path.join(repo, "node_modules", ".bin");
    if (process.platform === "win32") { const r = resolveCommand("stryker", { env: { PATH: bin, PATHEXT: ".CMD;.EXE" } }); if (r.cmd) return r; }
    else if (fs.existsSync(path.join(bin, "stryker"))) return { cmd: path.join(bin, "stryker"), prefix: [], via: "posix", file: path.join(bin, "stryker") };
  }
  const exe = name === "cargo-mutants" ? "cargo" : name === "pit" ? null : name;
  if (!exe) return null;
  if (process.platform === "win32") { const r = resolveCommand(exe, { env }); return r.cmd ? r : null; }
  const file = findOnPath(exe, { env });
  return file ? { cmd: file, prefix: [], via: "posix", file } : null;
}

// Run a located tool (already resolved: no second PATH lookup).
// The child gets none of the product's or the agent hosts' variables, and on the agent budget no credentials.
function runTool(loc, args, { cwd, env, timeoutMs, stripSecrets = true }) {
  return runTimeBoxed([loc, ...args], { cwd, env: childEnv(env, { stripSecrets }), timeoutMs });
}

// The files that decide what a mutation tool runs: the tool itself and the config the repo keeps for it.
const TOOL_CONFIG = {
  stryker: ["stryker.conf.json", "stryker.conf.js", "stryker.conf.mjs", "stryker.conf.cjs", ".stryker.conf.json", "package.json"],
  mutmut: ["setup.cfg", "pyproject.toml", "mutmut_config.py", "tox.ini"],
  "cargo-mutants": [".cargo/mutants.toml", "Cargo.toml", "build.rs"],
  pit: ["pom.xml", "build.gradle", "build.gradle.kts", "mvnw", "gradlew"],
  gremlins: [".gremlins.yaml", "go.mod"],
};

/** The trust fingerprint of a located mutation tool in this repo (see repo-trust.mjs). */
export function mutationFingerprint(tool, loc, repo) {
  const files = [loc?.file ?? loc?.cmd, ...(loc?.prefix ?? []).filter((p) => typeof p === "string" && path.isAbsolute(p)), ...(TOOL_CONFIG[tool] ?? []).map((f) => path.join(repo, f))].filter(Boolean);
  return filesFingerprint(`mutate:${tool}`, files, { root: repo });
}

const trustCheck = (repo, fp, env) => fingerprintTrusted(repo, fp, { env });

/**
 * Is the mutation tool for a language usable here, and which version?
 * @returns {Promise<{lang, tool, available: boolean, version?: string, setup?: string, loc?: object}>}
 */
export async function probeMutationTool({ repo, lang, env = process.env, timeoutMs = 15000 } = {}) {
  const meta = MUTATION_TOOLS[lang];
  if (!meta) return { lang, tool: null, available: false, setup: `no mutation tool known for ${lang}` };
  const base = { lang, tool: meta.tool };
  // The pit builds (mvn, gradle, their wrappers) run the repo's own build: trusted first, like the other tools.
  const gated = (p) => {
    const fp = mutationFingerprint("pit", p.loc, repo);
    return trustCheck(repo, fp, env) ? p : { ...base, available: false, refused: true, fp, setup: meta.setup, detail: "this repo's build has not been trusted" };
  };
  if (meta.tool === "pit") {
    const ov = env[OVERRIDE.pit];
    if (ov) { const loc = locate("pit", { repo, env }); return loc ? gated({ ...base, available: true, version: "override", loc }) : { ...base, available: false, setup: meta.setup }; }
    const pom = readText(path.join(repo, "pom.xml")), gradle = readText(path.join(repo, "build.gradle")) + readText(path.join(repo, "build.gradle.kts"));
    if (/pitest/.test(pom)) { const loc = locate("mvn", { repo, env }) ?? mvnw(repo); return loc ? gated({ ...base, available: true, version: "maven plugin", build: "maven", loc }) : { ...base, available: false, setup: "install Maven (or add mvnw)" }; }
    if (/pitest/.test(gradle)) { const loc = gradlew(repo) ?? locate("gradle", { repo, env }); return loc ? gated({ ...base, available: true, version: "gradle plugin", build: "gradle", loc }) : { ...base, available: false, setup: "install Gradle (or add gradlew)" }; }
    return { ...base, available: false, setup: meta.setup };
  }
  const loc = locate(meta.tool, { repo, env });
  if (!loc) return { ...base, available: false, setup: meta.setup };
  // Even the version probe runs the tool, and a repo ships its own (node_modules/.bin/stryker): the user trusts it first.
  const fp = mutationFingerprint(meta.tool, loc, repo);
  if (!trustCheck(repo, fp, env)) return { ...base, available: false, refused: true, fp, setup: meta.setup, detail: "this repo's mutation tool has not been trusted" };
  const args = meta.tool === "cargo-mutants" && !env[OVERRIDE["cargo-mutants"]] ? ["mutants", "--version"] : ["--version"];
  const r = await runTool(loc, args, { cwd: repo, env, timeoutMs });
  if (r.exit !== 0) return { ...base, available: false, setup: meta.setup, detail: r.timedOut ? "version probe timed out" : `version probe exit ${r.exit}` };
  const version = (/(\d+\.\d+(?:\.\d+)?)/.exec(r.tail ?? "") ?? [])[1] ?? "unknown";
  return { ...base, available: true, version, loc };
}
/** The mutation tools this repo has, as trust items for `verify trust-repo` (nothing is run to find them). */
export function mutationTrustItems({ repo, env = process.env } = {}) {
  const items = [];
  for (const meta of Object.values(MUTATION_TOOLS)) {
    let loc = null;
    if (meta.tool === "pit") {
      const pom = readText(path.join(repo, "pom.xml")), gradle = readText(path.join(repo, "build.gradle")) + readText(path.join(repo, "build.gradle.kts"));
      if (env[OVERRIDE.pit]) loc = locate("pit", { repo, env });
      else if (/pitest/.test(pom)) loc = locate("mvn", { repo, env }) ?? mvnw(repo);
      else if (/pitest/.test(gradle)) loc = gradlew(repo) ?? locate("gradle", { repo, env });
    } else loc = locate(meta.tool, { repo, env });
    if (loc) items.push({ shown: `${meta.tool} (mutation tool: ${path.basename(String(loc.file ?? loc.cmd))})`, fp: mutationFingerprint(meta.tool, loc, repo), trusted: false });
  }
  return items;
}
function readText(f) { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } }
function wrapper(repo, name) {
  const f = path.join(repo, process.platform === "win32" ? `${name}.cmd` : name);
  if (!fs.existsSync(f)) return null;
  return process.platform === "win32" ? (() => { const r = resolveCommand(name, { env: { PATH: repo, PATHEXT: ".CMD" } }); return r.cmd ? r : null; })() : { cmd: f, prefix: [], via: "posix", file: f };
}
const mvnw = (repo) => wrapper(repo, "mvnw");
const gradlew = (repo) => wrapper(repo, "gradlew");

// ---------------------------------------------------------------- report parsers

const STRYKER_KILLED = new Set(["Killed", "Timeout"]);
const STRYKER_LIVE = new Set(["Survived", "NoCoverage"]);
/** Stryker's mutation-testing-report-schema JSON (reports/mutation/mutation.json). */
export function parseStrykerReport(json, ranges = null) {
  const r = typeof json === "string" ? JSON.parse(json) : json;
  const out = emptyCounts();
  for (const [file, f] of Object.entries(r.files ?? {})) {
    for (const m of f.mutants ?? []) {
      const line = m.location?.start?.line;
      if (ranges && !inRanges(ranges, file, line)) continue;
      if (STRYKER_KILLED.has(m.status)) out.killed++;
      else if (STRYKER_LIVE.has(m.status)) { out.survived++; if (m.status === "NoCoverage") out.noCoverage++; out.survivors.push({ file, line, mutator: m.mutatorName, replacement: m.replacement ?? null }); }
      else continue; // Ignored, CompileError, RuntimeError, Pending
      out.total++;
    }
  }
  return finish(out);
}
/** cargo-mutants mutants.out/outcomes.json. */
export function parseCargoMutants(json) {
  const r = typeof json === "string" ? JSON.parse(json) : json;
  const out = emptyCounts();
  for (const o of r.outcomes ?? []) {
    const s = o.summary;
    if (s === "Success" || s === "Unviable") continue; // baseline / does not build
    out.total++;
    if (s === "CaughtMutant" || s === "Timeout") out.killed++;
    else if (s === "MissedMutant") { out.survived++; const m = o.scenario?.Mutant ?? {}; out.survivors.push({ file: m.file ?? null, line: m.span?.start?.line ?? null, mutator: m.genre ?? null, replacement: m.replacement ?? null }); }
  }
  return finish(out);
}
/** PIT mutations.xml. */
export function parsePitXml(xml) {
  const out = emptyCounts();
  for (const m of xml.matchAll(/<mutation\b([^>]*)>([\s\S]*?)<\/mutation>/g)) {
    const status = /status=['"](\w+)['"]/.exec(m[1])?.[1];
    const tag = (t) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(m[2])?.[1] ?? null;
    if (status === "KILLED" || status === "TIMED_OUT" || status === "MEMORY_ERROR") { out.killed++; out.total++; }
    else if (status === "SURVIVED" || status === "NO_COVERAGE") { out.survived++; out.total++; if (status === "NO_COVERAGE") out.noCoverage++; out.survivors.push({ file: tag("sourceFile"), line: Number(tag("lineNumber")) || null, mutator: tag("mutator"), replacement: tag("description") }); }
  }
  return finish(out);
}
/** mutmut `results` text: "<name>: survived" lines (3.x) or "Survived 🙁 (n)" blocks (2.x). */
export function parseMutmutResults(text, runTail = "") {
  const out = emptyCounts();
  const lines = text.split("\n");
  for (const l of lines) {
    const m = /^\s*([\w.:\[\]-]+):\s*(survived|killed|no tests|timeout|suspicious)\s*$/i.exec(l);
    if (!m) continue;
    const s = m[2].toLowerCase();
    out.total++;
    if (s === "killed" || s === "timeout") out.killed++;
    else { out.survived++; if (s === "no tests") out.noCoverage++; out.survivors.push({ file: null, line: null, mutator: m[1], replacement: null }); }
  }
  if (!out.total) {
    const k = /(\d+)\s*\/\s*(\d+)\s+🎉\s*(\d+)/.exec(runTail);
    const sv = /🙁\s*(\d+)/.exec(runTail);
    if (k) { out.killed = Number(k[3]); out.survived = sv ? Number(sv[1]) : 0; out.total = out.killed + out.survived; }
  }
  return finish(out);
}
/** gremlins --output JSON. */
export function parseGremlins(json) {
  const r = typeof json === "string" ? JSON.parse(json) : json;
  const out = emptyCounts();
  for (const f of r.files ?? []) for (const m of f.mutations ?? []) {
    if (m.status === "KILLED" || m.status === "TIMED OUT") { out.killed++; out.total++; }
    else if (m.status === "LIVED" || m.status === "NOT COVERED") { out.survived++; out.total++; if (m.status === "NOT COVERED") out.noCoverage++; out.survivors.push({ file: f.file_name ?? null, line: m.line ?? null, mutator: m.type ?? null, replacement: null }); }
  }
  if (!out.total && (r.mutants_killed != null || r.mutants_lived != null)) { out.killed = r.mutants_killed ?? 0; out.survived = (r.mutants_lived ?? 0) + (r.mutants_not_covered ?? 0); out.total = out.killed + out.survived; }
  return finish(out);
}
function emptyCounts() { return { total: 0, killed: 0, survived: 0, noCoverage: 0, survivors: [] }; }
function finish(o) { return { ...o, score: o.total ? Math.round((o.killed / o.total) * 1000) / 10 : null }; }
function inRanges(ranges, file, line) {
  const norm = (p) => p.replace(/\\/g, "/");
  for (const [f, rs] of Object.entries(ranges)) if (norm(file).endsWith(norm(f)) && rs.some(([a, b]) => line >= a && line <= b)) return true;
  return false;
}

// ---------------------------------------------------------------- run

/**
 * Mutation check on the lines changed since `base`.
 * @param {object} o
 * @param {string} o.repo
 * @param {string} [o.base="HEAD"]   compare the working tree (or `head`) with this ref
 * @param {string} [o.head]
 * @param {string} [o.lang]          default: the language with the most changed source files
 * @param {number} [o.timeoutMs=300000]
 * @returns {Promise<{status: "ok"|"not-set-up"|"no-changes"|"unsupported"|"timeout"|"error", tool?: string, version?: string, setup?: string, score?: number|null, total?: number, killed?: number, survived?: number, noCoverage?: number, survivors?: object[], files?: string[], ms?: number, detail?: string}>}
 */
export async function mutate({ repo, base = "HEAD", head, lang, timeoutMs = 300000, env = process.env, stripSecrets = true } = {}) {
  const t0 = Date.now();
  const b = resolveCommit(repo, base, env), h = head ? resolveCommit(repo, head, env) : null;
  const changed = changedFiles({ repo, base: b, head: h ?? undefined, env });
  const src = changed.filter((f) => f.status !== "D" && langOf(f.path) && !isTestFile(f.path, readText(path.join(repo, f.path))));
  const byLang = {};
  for (const f of src) (byLang[langOf(f.path)] ??= []).push(f.path);
  lang ??= Object.entries(byLang).sort((x, y) => y[1].length - x[1].length)[0]?.[0];
  const files = byLang[lang] ?? [];
  if (!files.length) return { status: "no-changes", detail: "no changed source lines to mutate" };
  const probe = await probeMutationTool({ repo, lang, env });
  if (!probe.tool) return { status: "unsupported", detail: probe.setup };
  if (probe.refused) return { status: "refused", tool: probe.tool, detail: `refused: ${probe.tool} is this repo's own tool and runs its code under your account; the user runs \`verify trust-repo\` in their own terminal first` };
  if (!probe.available) return { status: "not-set-up", tool: probe.tool, setup: probe.setup, detail: `not set up: ${probe.setup} (needs your OK)` };
  const diff = gitDiff(repo, b, h, files, env);
  const ranges = parseChangedLines(diff);
  const common = { tool: probe.tool, version: probe.version, files };
  // Every tool runs in a throwaway worktree of the code under test: reports, caches and
  // in-place mutations (mutmut 2.x) never touch the user's tree.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mutate-"));
  let wt = null;
  try {
    wt = throwawayWorktree(repo, h ?? resolveCommit(repo, "HEAD", env), env);
    if (!h) overlayWorkingTree(repo, wt.dir, changed);
    linkDeps(repo, wt.dir);
    const cwd = wt.dir;
    const left = () => Math.max(1000, timeoutMs - (Date.now() - t0));
    const run = (args) => runTool(probe.loc, args, { cwd, env, timeoutMs: left(), stripSecrets });
    // A report counts only when this run wrote it (no stale report gives a false ok).
    const fresh = (f) => { try { return fs.statSync(f).mtimeMs >= t0 - 1000; } catch { return false; } };
    let res, counts = null;
    switch (probe.tool) {
      case "stryker": {
        const mutateArgs = Object.entries(ranges).flatMap(([f, rs]) => rs.map(([x, y]) => `${f}:${x}-${y}`));
        if (!mutateArgs.length) return { status: "no-changes", ...common, detail: "only deleted lines" };
        const rep = path.join(cwd, "reports", "mutation", "mutation.json");
        fs.rmSync(rep, { force: true });
        res = await run(["run", "--reporters", "json,clear-text", "--mutate", mutateArgs.join(",")]);
        if (ok(res) && fresh(rep)) counts = parseStrykerReport(fs.readFileSync(rep, "utf8"), ranges);
        break;
      }
      case "mutmut": {
        const v2 = /^2\./.test(probe.version);
        const globs = files.map((f) => `${f.replace(/\\/g, "/").replace(/^src\//, "").replace(/\.py$/, "").replace(/\//g, ".")}*`);
        res = await run(v2 ? ["run", "--paths-to-mutate", files.join(",")] : ["run", ...globs]);
        if (ok(res)) { const r2 = await run(v2 ? ["results"] : ["results", "--all", "true"]); if (ok(r2)) counts = parseMutmutResults(r2.tail ?? "", res.tail ?? ""); }
        break;
      }
      case "cargo-mutants": {
        const df = path.join(tmp, "changes.diff"); fs.writeFileSync(df, diff);
        const pre = env[OVERRIDE["cargo-mutants"]] ? [] : ["mutants"];
        res = await run([...pre, "--in-diff", df, "--json", "--output", tmp]);
        const oj = path.join(tmp, "mutants.out", "outcomes.json");
        if (ok(res) && fresh(oj)) counts = parseCargoMutants(fs.readFileSync(oj, "utf8"));
        break;
      }
      case "gremlins": {
        const oj = path.join(tmp, "gremlins.json");
        res = await run(["unleash", "--diff", b, "--output", oj]);
        if (ok(res) && fresh(oj)) counts = parseGremlins(fs.readFileSync(oj, "utf8"));
        break;
      }
      case "pit": {
        const classes = files.map((f) => f.replace(/\\/g, "/").replace(/^.*?src\/main\/java\//, "").replace(/\.java$/, "").replace(/\//g, ".")).join(",");
        const outDir = path.join(cwd, probe.build === "gradle" ? "build" : "target");
        res = await run(probe.build === "gradle" ? ["pitest", `-Ppitest.targetClasses=${classes}`] : ["-q", "org.pitest:pitest-maven:mutationCoverage", `-DtargetClasses=${classes}`, "-DoutputFormats=XML", "-DtimestampedReports=false"]);
        const xml = findFile(outDir, "mutations.xml");
        if (ok(res) && xml && fresh(xml)) counts = parsePitXml(fs.readFileSync(xml, "utf8"));
        break;
      }
    }
    const ms = Date.now() - t0;
    if (res.timedOut) return { status: "timeout", ...common, ms, detail: `time box ${Math.round(timeoutMs / 1000)} s` };
    if (!counts) return { status: "error", ...common, ms, detail: `${probe.tool} ${res.error ? `failed to start: ${res.error}` : `exited ${res.exit}`} without a fresh report` };
    return { status: "ok", ...common, ...counts, ms };
  } finally {
    wt?.remove();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// A mutation tool exits non-zero when mutants survive (Stryker below its break threshold,
// cargo-mutants 2): any real exit code counts; a spawn error or a kill does not.
const ok = (r) => r && r.exit != null && !r.error && !r.timedOut;

// Copy the working tree's changes (relative to the worktree's commit) into the worktree.
function overlayWorkingTree(repo, dir, changed) {
  for (const f of changed) {
    const dst = path.join(dir, f.path);
    if (f.status === "D") { fs.rmSync(dst, { force: true }); continue; }
    if (f.status === "R" && f.oldPath) fs.rmSync(path.join(dir, f.oldPath), { force: true });
    const srcFile = path.join(repo, f.path);
    if (!fs.existsSync(srcFile)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(srcFile, dst);
  }
}
function gitDiff(repo, base, head, files, env) {
  return safeGit(repo, env, { drop: [] })(["diff", "-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/", base, ...(head ? [head] : []), "--", ...files], { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
}
function findFile(dir, name, depth = 0) {
  if (depth > 6) return null;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of ents) { const p = path.join(dir, e.name); if (e.isFile() && e.name === name) return p; }
  for (const e of ents) if (e.isDirectory()) { const f = findFile(path.join(dir, e.name), name, depth + 1); if (f) return f; }
  return null;
}
