// src/verify/mutate.mjs: changed-line scoping, tool probing, report parsing, time boxes.
// Uses a fake "stryker" (a node script) so nothing is downloaded or installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { grantFingerprints } from "../src/verify/repo-trust.mjs";
import { issueProof } from "../src/security/user-proof.mjs";
import { mutate, mutationTrustItems, probeMutationTool, parseChangedLines, parseStrykerReport, parseCargoMutants, parsePitXml, parseMutmutResults, parseGremlins, MUTATION_TOOLS } from "../src/verify/mutate.mjs";

const STUB = `import fs from "node:fs";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("4.6.0"); process.exit(0); }
fs.writeFileSync(process.env.STUB_ARGS, JSON.stringify({ a, cwd: process.cwd() }));
fs.writeFileSync("src/sum.mjs", "MUTATED IN PLACE");
if (process.env.STUB_NO_REPORT) process.exit(0);
if (process.env.STUB_SLEEP) { setTimeout(() => {}, 60000); }
else {
  fs.mkdirSync("reports/mutation", { recursive: true });
  fs.writeFileSync("reports/mutation/mutation.json", JSON.stringify({ schemaVersion: "2", files: { "src/sum.mjs": { mutants: [
    { id: "1", mutatorName: "ArithmeticOperator", replacement: "a - b", status: "Killed", location: { start: { line: 2, column: 1 }, end: { line: 2, column: 9 } } },
    { id: "2", mutatorName: "ConditionalExpression", replacement: "true", status: "Survived", location: { start: { line: 3, column: 1 }, end: { line: 3, column: 9 } } },
    { id: "3", mutatorName: "StringLiteral", replacement: "\\"\\"", status: "Survived", location: { start: { line: 9, column: 1 }, end: { line: 9, column: 9 } } },
    { id: "4", mutatorName: "BlockStatement", status: "Ignored", location: { start: { line: 2, column: 1 }, end: { line: 2, column: 9 } } }
  ] } } }));
}
`;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mutate-t-"));
  const g = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  g("init", "-q"); g("config", "user.email", "t@example.invalid"); g("config", "user.name", "t"); g("config", "commit.gpgsign", "false"); g("config", "core.autocrlf", "false");
  fs.mkdirSync(path.join(dir, "src")); fs.mkdirSync(path.join(dir, "test"));
  fs.writeFileSync(path.join(dir, "package.json"), "{\"type\":\"module\"}\n");
  fs.writeFileSync(path.join(dir, "src/sum.mjs"), "// sum\nexport const sum = (a, b) => a - b;\nexport const pos = (n) => n > 0;\n\n\n\n\n\nexport const name = 'sum';\n");
  fs.writeFileSync(path.join(dir, "test/sum.test.mjs"), "import { test } from 'node:test';\ntest('t', () => {});\n");
  g("add", "-A"); g("commit", "-q", "-m", "base");
  const base = g("rev-parse", "HEAD").trim();
  fs.writeFileSync(path.join(dir, "src/sum.mjs"), "// sum\nexport const sum = (a, b) => a + b;\nexport const pos = (n) => n >= 0;\n\n\n\n\n\nexport const name = 'sum';\n");
  fs.writeFileSync(path.join(dir, "test/sum.test.mjs"), "import { test } from 'node:test';\ntest('t', () => { });\n");
  const stub = path.join(dir, "..", `${path.basename(dir)}-stryker.mjs`);
  fs.writeFileSync(stub, STUB);
  return { dir, base, stub, done: () => { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(stub, { force: true }); } };
}
const ARGS = path.join(os.tmpdir(), `ad-stub-args-${process.pid}.json`);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mutate-root-"));
const cleanEnv = (extra = {}) => { const e = { ...process.env, AD_ROOT: ROOT }; delete e.AD_VERIFY_STRYKER; return { ...e, STUB_ARGS: ARGS, ...extra }; };
// The user ran `verify trust-repo` once for this repo: its mutation tool may run (repo-trust.mjs).
process.on("exit", () => fs.rmSync(ROOT, { recursive: true, force: true }));
const trusted = (s, extra = {}) => { const env = cleanEnv(extra); grantFingerprints(s.dir, mutationTrustItems({ repo: s.dir, env }).map((i) => i.fp), { env, proof: issueProof() }); return env; };
// PATH holding only git (so no stryker can be found)
const gitOnlyPath = () => { const g = execFileSync(process.platform === "win32" ? "where" : "which", ["git"], { encoding: "utf8" }).trim().split(/\r?\n/)[0]; return path.dirname(g); };

test("parseChangedLines: added/changed ranges of the new side", () => {
  const d = "diff --git a/src/a.js b/src/a.js\n--- a/src/a.js\n+++ b/src/a.js\n@@ -2 +2 @@\n-x\n+y\n@@ -5,0 +6,3 @@\n+a\n+b\n+c\n@@ -9,2 +11,0 @@\n-d\n-e\n--- a/gone.js\n+++ /dev/null\n@@ -1 +0,0 @@\n-z\n";
  assert.deepEqual(parseChangedLines(d), { "src/a.js": [[2, 2], [6, 8]] });
});

test("mutate runs the repo's stryker on changed lines only and parses score + survivors", async () => {
  const s = setup();
  try {
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { AD_VERIFY_STRYKER: s.stub }), timeoutMs: 60000 });
    assert.equal(res.status, "ok", JSON.stringify(res));
    assert.equal(res.tool, "stryker"); assert.equal(res.version, "4.6.0");
    assert.deepEqual(res.files, ["src/sum.mjs"], "test files are not mutated");
    const { a: args, cwd } = JSON.parse(fs.readFileSync(ARGS, "utf8"));
    assert.equal(args[0], "run");
    assert.match(cwd, /ad-verify-wt-/, "runs in a throwaway worktree");
    assert.equal(args[args.indexOf("--mutate") + 1], "src/sum.mjs:2-3");
    assert.equal(res.total, 2); assert.equal(res.killed, 1); assert.equal(res.survived, 1); assert.equal(res.score, 50);
    assert.deepEqual(res.survivors, [{ file: "src/sum.mjs", line: 3, mutator: "ConditionalExpression", replacement: "true" }]);
  } finally { s.done(); }
});

test("mutate is time-boxed", async () => {
  const s = setup();
  try {
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { AD_VERIFY_STRYKER: s.stub, STUB_SLEEP: "1" }), timeoutMs: 1500 });
    assert.equal(res.status, "timeout");
  } finally { s.done(); }
});

test("no tool: not set up, with the setup command, and nothing installed", async () => {
  const s = setup();
  try {
    const env = cleanEnv({ PATH: gitOnlyPath() });
    const res = await mutate({ repo: s.dir, base: s.base, env });
    assert.equal(res.status, "not-set-up");
    assert.match(res.detail, /^not set up: npm install --save-dev @stryker-mutator\/core.*needs your OK/);
    assert.ok(!fs.existsSync(path.join(s.dir, "node_modules")), "nothing installed");
    for (const lang of ["py", "rs", "go", "java"]) {
      const p = await probeMutationTool({ repo: s.dir, lang, env });
      assert.equal(p.available, false, lang); assert.equal(p.setup.length > 0, true);
    }
    assert.equal((await probeMutationTool({ repo: s.dir, lang: "rb", env })).tool, null);
    assert.deepEqual(Object.keys(MUTATION_TOOLS).sort(), ["go", "java", "js", "py", "rs"]);
  } finally { s.done(); }
});

test("no changed source lines: no-changes", async () => {
  const s = setup();
  try {
    execFileSync("git", ["checkout", "--", "src/sum.mjs"], { cwd: s.dir });
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { AD_VERIFY_STRYKER: s.stub }) });
    assert.equal(res.status, "no-changes");
  } finally { s.done(); }
});

test("a stryker found on PATH is used (POSIX shim)", { skip: process.platform === "win32" }, async () => {
  const s = setup();
  try {
    const bin = path.join(s.dir, "..", `${path.basename(s.dir)}-bin`);
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "stryker"), `#!/bin/sh\nexec "${process.execPath}" "${s.stub}" "$@"\n`, { mode: 0o755 });
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { PATH: `${bin}:${process.env.PATH}` }) });
    fs.rmSync(bin, { recursive: true, force: true });
    assert.equal(res.status, "ok"); assert.equal(res.score, 50);
  } finally { s.done(); }
});

test("report parsers: cargo-mutants, PIT, mutmut, gremlins, stryker without ranges", () => {
  const c = parseCargoMutants({ outcomes: [
    { summary: "Success" }, { summary: "CaughtMutant" }, { summary: "Timeout" }, { summary: "Unviable" },
    { summary: "MissedMutant", scenario: { Mutant: { file: "src/lib.rs", span: { start: { line: 7 } }, genre: "FnValue", replacement: "0" } } },
  ] });
  assert.deepEqual([c.total, c.killed, c.survived, c.score], [3, 2, 1, 66.7]);
  assert.deepEqual(c.survivors[0], { file: "src/lib.rs", line: 7, mutator: "FnValue", replacement: "0" });

  const p = parsePitXml(`<mutations><mutation detected='true' status='KILLED'><sourceFile>A.java</sourceFile><lineNumber>3</lineNumber><mutator>M</mutator></mutation>
<mutation detected='false' status='SURVIVED'><sourceFile>A.java</sourceFile><lineNumber>5</lineNumber><mutator>org.pitest.Neg</mutator><description>negated</description></mutation>
<mutation detected='false' status='NO_COVERAGE'><sourceFile>A.java</sourceFile><lineNumber>6</lineNumber><mutator>X</mutator></mutation></mutations>`);
  assert.deepEqual([p.total, p.killed, p.survived, p.noCoverage], [3, 1, 2, 1]);
  assert.deepEqual(p.survivors[0], { file: "A.java", line: 5, mutator: "org.pitest.Neg", replacement: "negated" });

  const m = parseMutmutResults("app.x__mutmut_1: killed\napp.x__mutmut_2: survived\napp.y__mutmut_1: no tests\n");
  assert.deepEqual([m.total, m.killed, m.survived, m.noCoverage], [3, 1, 2, 1]);
  const m2 = parseMutmutResults("", "⠋ 10/10  🎉 7  ⏰ 0  🤔 0  🙁 3  🔇 0");
  assert.deepEqual([m2.total, m2.killed, m2.survived], [10, 7, 3]);

  const gr = parseGremlins({ files: [{ file_name: "a.go", mutations: [{ line: 4, status: "KILLED", type: "CONDITIONALS_BOUNDARY" }, { line: 9, status: "LIVED", type: "ARITHMETIC_BASE" }, { line: 10, status: "NOT COVERED", type: "X" }] }] });
  assert.deepEqual([gr.total, gr.killed, gr.survived, gr.noCoverage], [3, 1, 2, 1]);
  assert.deepEqual(parseGremlins({ mutants_killed: 4, mutants_lived: 1 }).score, 80);

  const st = parseStrykerReport({ files: { "a.js": { mutants: [{ status: "Timeout", location: { start: { line: 1 } } }, { status: "NoCoverage", mutatorName: "X", location: { start: { line: 2 } } }, { status: "CompileError", location: { start: { line: 3 } } }] } } });
  assert.deepEqual([st.total, st.killed, st.survived, st.noCoverage, st.score], [2, 1, 1, 1, 50]);
  assert.equal(parseStrykerReport({ files: {} }).score, null);
});


test("mutate leaves no files and no mutants in the user's tree", async () => {
  const s = setup();
  try {
    const before = execFileSync("git", ["status", "--porcelain", "--ignored"], { cwd: s.dir, encoding: "utf8" });
    const src = fs.readFileSync(path.join(s.dir, "src/sum.mjs"), "utf8");
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { AD_VERIFY_STRYKER: s.stub }), timeoutMs: 60000 });
    assert.equal(res.status, "ok");
    assert.equal(fs.readFileSync(path.join(s.dir, "src/sum.mjs"), "utf8"), src, "an in-place mutation stayed in the worktree");
    assert.equal(execFileSync("git", ["status", "--porcelain", "--ignored"], { cwd: s.dir, encoding: "utf8" }), before, "no reports or caches left");
    assert.equal(execFileSync("git", ["worktree", "list"], { cwd: s.dir, encoding: "utf8" }).trim().split("\n").length, 1);
  } finally { s.done(); }
});

test("a stale report is never parsed: no fresh report is an error, not ok", async () => {
  const s = setup();
  try {
    fs.mkdirSync(path.join(s.dir, "reports/mutation"), { recursive: true });
    fs.writeFileSync(path.join(s.dir, "reports/mutation/mutation.json"), JSON.stringify({ files: { "src/sum.mjs": { mutants: [{ status: "Killed", location: { start: { line: 2 } } }] } } }));
    execFileSync("git", ["add", "-f", "reports"], { cwd: s.dir });
    execFileSync("git", ["commit", "-qm", "stale report"], { cwd: s.dir });
    const res = await mutate({ repo: s.dir, base: s.base, env: trusted(s, { AD_VERIFY_STRYKER: s.stub, STUB_NO_REPORT: "1" }), timeoutMs: 60000 });
    assert.equal(res.status, "error", JSON.stringify(res));
  } finally { s.done(); }
});

test("mutate refuses an option-shaped base", async () => {
  const s = setup();
  try {
    await assert.rejects(mutate({ repo: s.dir, base: "--output=/tmp/x", env: trusted(s, { AD_VERIFY_STRYKER: s.stub }) }), /not a commit/);
  } finally { s.done(); }
});
