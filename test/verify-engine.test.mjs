// The verify engine (src/verify): detect, select, run, summary, state, evidence,
// on the fixture projects in test/fixtures/verify, with a temp home.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fixture, touch, tempHomeEnv, cleanup, hasPython, tmpDir, git, trustRepo } from "../testkit/verify-fixtures.mjs";
import { detectProject, workspacePackages } from "../src/verify/detect.mjs";
import { selectTechniques, TECHNIQUES, BUDGET_SKIP, classifyPath } from "../src/verify/select.mjs";
import { parseCounts, resolveTool, buildArgv, runPlan, runTechnique, toolCandidates } from "../src/verify/run.mjs";
import { renderSummary, verdict } from "../src/verify/summary.mjs";
import { projectSlug, verifyDir, setRunState, getRunState, clearRunState, runStatePath, RUN_TTL_MS } from "../src/verify/state.mjs";
import { scrubCommand, evidenceRecord, writeEvidence, pruneEvidence, evidenceDir } from "../src/verify/evidence.mjs";
import { verifyMain } from "../src/verify/cli.mjs";

after(cleanup);

const run = async (argv, env) => {
  const lines = [];
  const errs = [];
  const code = await verifyMain(argv, { out: (l) => lines.push(l), err: (l) => errs.push(l), env });
  return { code, out: lines.join("\n"), err: errs.join("\n") };
};

test("parseCounts reads node:test, jest, vitest, pytest and unittest summaries", () => {
  assert.deepEqual(parseCounts("# tests 3\n# suites 0\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n"), { passed: 2, failed: 0, skipped: 1, total: 3, runner: "node:test" });
  assert.deepEqual(parseCounts("ℹ tests 4\nℹ pass 3\nℹ fail 1\nℹ skipped 0\nℹ todo 0\n", "node:test"), { passed: 3, failed: 1, skipped: 0, total: 4, runner: "node:test" });
  assert.deepEqual(parseCounts("Test Suites: 1 failed, 1 total\nTests:       1 failed, 2 skipped, 5 passed, 8 total\n", "jest"), { passed: 5, failed: 1, skipped: 2, total: 8, runner: "jest" });
  assert.deepEqual(parseCounts(" Test Files  1 passed (1)\n      Tests  4 passed | 1 skipped (5)\n", "vitest"), { passed: 4, failed: 0, skipped: 1, total: 5, runner: "vitest" });
  assert.deepEqual(parseCounts("\u001b[32m      Tests  1 failed | 2 passed (3)\u001b[0m\n", "vitest"), { passed: 2, failed: 1, skipped: 0, total: 3, runner: "vitest" });
  assert.deepEqual(parseCounts("....F\n===== 1 failed, 4 passed, 1 skipped in 0.12s =====\n", "pytest"), { passed: 4, failed: 1, skipped: 1, total: 6, runner: "pytest" });
  assert.deepEqual(parseCounts("2 passed in 0.01s\n", "pytest"), { passed: 2, failed: 0, skipped: 0, total: 2, runner: "pytest" });
  assert.deepEqual(parseCounts("..s\n----------------------------------------------------------------------\nRan 3 tests in 0.001s\n\nOK (skipped=1)\n", "unittest"), { passed: 2, failed: 0, skipped: 1, total: 3, runner: "unittest" });
  assert.deepEqual(parseCounts("Ran 4 tests in 0.002s\n\nFAILED (failures=1, errors=1)\n", "unittest"), { passed: 2, failed: 2, skipped: 0, total: 4, runner: "unittest" });
  assert.equal(parseCounts("nothing useful here"), null);
});

test("detect: JS (vitest + TS), node:test, Python, unsupported Ruby; no network, files only", () => {
  const v = detectProject(fixture("js-vitest", { commit: false }), { changed: null });
  assert.equal(v.stacks.length, 1);
  assert.equal(v.stacks[0].runner, "vitest");
  assert.equal(v.stacks[0].typescript, true);
  assert.equal(v.stacks[0].scripts.test, "test");
  assert.equal(v.stacks[0].scripts.lint, "lint");
  assert.equal(v.stacks[0].hasTests, true);
  const n = detectProject(fixture("js-node-test", { commit: false }), { changed: null });
  assert.equal(n.stacks[0].runner, "node:test");
  const p = detectProject(fixture("python-pytest", { commit: false }), { changed: null });
  assert.equal(p.stacks[0].kind, "python");
  assert.equal(p.stacks[0].runner, "pytest");
  assert.equal(p.stacks[0].testFiles, 1);
  const r = detectProject(fixture("unsupported", { commit: false }), { changed: null });
  assert.deepEqual(r.stacks, []);
  assert.deepEqual(r.unsupported, ["Ruby"]);
  const nt = detectProject(fixture("no-tests", { commit: false }), { changed: null });
  assert.equal(nt.stacks[0].hasTests, false, "npm's default 'no test specified' script is no test");
});

test("detect + select: a monorepo verifies only the package the git diff touches", () => {
  const dir = fixture("monorepo");
  touch(dir, "packages/alpha/index.mjs");
  const d = detectProject(dir);
  assert.equal(d.monorepo, true);
  assert.deepEqual(d.packages, ["packages/alpha", "packages/beta"]);
  assert.deepEqual(d.changed, ["packages/alpha/index.mjs"]);
  assert.deepEqual(d.stacks.map((s) => s.dir), ["packages/alpha"]);
  const plan = selectTechniques(d, { budget: "agent" });
  assert.ok(plan.techniques.length && plan.techniques.every((t) => t.stack === "packages/alpha"));
  assert.ok(plan.techniques.every((t) => /alpha: touched by the diff/.test(t.reason)));
  assert.ok(plan.skipped.some((s) => s.stack === "packages/beta" && /not touched by the diff/.test(s.reason)));
});

test("select: docs-only, tiny and unsupported diffs run nothing and say why", () => {
  const docs = fixture("docs-only");
  touch(docs, "docs/guide.md", "More.\n");
  const p1 = selectTechniques(detectProject(docs));
  assert.equal(p1.nothing, "a docs-only change");
  assert.equal(p1.techniques.length, 0);
  const s1 = renderSummary({ plan: p1, results: [] });
  assert.match(s1, /No applicable technique for a docs-only change; ran nothing/);
  assert.match(s1, /not a pass/);
  assert.equal(verdict(p1, []), "nothing");

  const tiny = fixture("docs-only");
  fs.writeFileSync(path.join(tiny, ".editorconfig"), "root = true\n");
  assert.equal(selectTechniques(detectProject(tiny)).nothing, "a tiny change with no code files");

  const rb = fixture("unsupported");
  touch(rb, "lib/greeter.rb", "# changed\n");
  const p3 = selectTechniques(detectProject(rb));
  assert.equal(p3.nothing, "an unsupported stack (Ruby)");
  assert.match(renderSummary({ plan: p3 }), /No applicable technique for an unsupported stack \(Ruby\); ran nothing/);
  assert.equal(classifyPath("README.md"), "docs");
  assert.equal(classifyPath("src/a.test.ts"), "test");
});

test("select: the 60 s agent budget skips what doesn't fit and says how to get the full plan", () => {
  const dir = fixture("js-vitest", { commit: false });
  const d = detectProject(dir, { changed: null });
  const agent = selectTechniques(d, { budget: "agent" });
  assert.deepEqual(agent.techniques.map((t) => t.id), ["unit-tests", "typecheck"]);
  const lint = agent.skipped.find((s) => s.id === "lint");
  assert.equal(lint.reason, BUDGET_SKIP("agent"));
  assert.equal(lint.reason, "skipped (budget: 60 s — run verify-run for the full plan)");
  assert.ok(agent.estimate <= 60);
  for (const t of agent.techniques) assert.ok(t.timeBox <= 60, "per-technique time box within the budget");
  const full = selectTechniques(d, { budget: "full" });
  assert.deepEqual(full.techniques.map((t) => t.id), ["unit-tests", "typecheck", "lint"]);
  assert.match(renderSummary({ plan: agent, results: [] }), /Run verify-run for the full plan|skipped \(budget: 60 s/);
  assert.throws(() => selectTechniques(d, { budget: "forever" }), /unknown budget/);
});

test("Windows-safe commands: argv arrays of strings, no shell syntax, no shell option anywhere", () => {
  const dirs = ["js-vitest", "js-node-test", "python-pytest", "no-tests"].map((n) => fixture(n, { commit: false }));
  for (const dir of dirs) {
    const d = detectProject(dir, { changed: ["src/sum.ts", "src/math.mjs", "calc.py", "index.mjs"].filter((f) => fs.existsSync(path.join(dir, f))) });
    for (const t of selectTechniques(d, { budget: "full" }).techniques) {
      for (const c of t.commands) {
        assert.ok(["node", "npm", "pnpm", "yarn", "bun", "python"].includes(c.tool), c.tool);
        assert.ok(Array.isArray(c.args) && c.args.every((a) => typeof a === "string"));
        for (const a of c.args) assert.doesNotMatch(a, /&&|\|\||[|;<>`$]|^\s|\s$/, `no shell syntax in ${a}`);
      }
    }
  }
  // node is always this Node; npm is the npm that ships with it, run by node (no .cmd shim).
  assert.deepEqual(resolveTool("node"), { cmd: process.execPath, prefix: [] });
  const npm = resolveTool("npm");
  assert.ok(npm, "npm resolves");
  if (npm.cmd === process.execPath) assert.match(npm.prefix[0], /npm-cli\.js$/);
  assert.deepEqual(toolCandidates("python", "win32"), ["python", "py", "python3"]);
  assert.deepEqual(toolCandidates("python", "linux"), ["python3", "python"]);
  assert.throws(() => buildArgv({ cmd: "x", prefix: [] }, [1]), /strings/);
  const src = ["run.mjs", "detect.mjs", "cli.mjs"].map((f) => fs.readFileSync(new URL(`../src/verify/${f}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(src, /shell:\s*true/);
  assert.doesNotMatch(src, /\bexec(Sync)?\(/);
  assert.ok(TECHNIQUES.every((t) => t.timeBox.agent <= 60 && t.timeBox.full <= 300));
});

test("run: node:test fixture passes with counts; the summary is written to the state path", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  const r = await run(["run", "--cwd", dir, "--session", "s1"], env);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /All selected checks passed/);
  assert.match(r.out, /PASS Unit tests — 2 passed, 0 failed, 1 skipped, exit 0/);
  assert.match(r.out, /PASS Syntax check of changed files/);
  assert.match(r.err, /running \S+ \(1\/2\)/, "streamed progress");
  const file = path.join(env.AD_ROOT, "verify", projectSlug(dir), "last-summary.md");
  assert.ok(r.out.includes(`Summary file: ${file}`));
  assert.equal(fs.readFileSync(file, "utf8"), r.out);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const rep = await run(["report", "--cwd", dir], env);
  assert.equal(rep.out, r.out);
  const st = getRunState(dir, "s1", { env });
  assert.equal(st.verdict, "pass");
  const ev = fs.readdirSync(evidenceDir(dir, { env }));
  assert.equal(ev.length, 1);
  const rec = JSON.parse(fs.readFileSync(path.join(evidenceDir(dir, { env }), ev[0]), "utf8"));
  assert.deepEqual(rec.results.find((x) => x.technique === "unit-tests").counts, { passed: 2, failed: 0, skipped: 1, total: 3, runner: "node:test" });
  assert.ok(!JSON.stringify(rec).includes("# pass"), "never raw output");
});

test("run: a failing test fails the run (exit 1) and the summary says what to do", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  fs.writeFileSync(path.join(dir, "src", "math.mjs"), "export const add = (a, b) => a - b;\n");
  const r = await run(["run", "--cwd", dir, "--json"], env);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.equal(j.verdict, "fail");
  const t = j.results.find((x) => x.id === "unit-tests");
  assert.equal(t.status, "fail");
  assert.equal(t.counts.failed, 2);
  assert.match(fs.readFileSync(j.file, "utf8"), /Fix the failing checks above/);
});

test("run: no tests found is never a pass; it offers a first test", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("no-tests");
  trustRepo(dir, env);
  touch(dir, "index.mjs");
  const r = await run(["run", "--cwd", dir], env);
  assert.equal(r.code, 0);
  assert.match(r.out, /No tests found — never a pass/);
  assert.match(r.out, /offer to add a first test/);
  assert.doesNotMatch(r.out, /All selected checks passed/);
  assert.match(r.out, /unit-tests — no tests found/);
});

test("run: docs-only and unsupported projects run nothing", async () => {
  const { env } = tempHomeEnv();
  const docs = fixture("docs-only");
  trustRepo(docs, env);
  touch(docs, "docs/guide.md", "x\n");
  const a = await run(["run", "--cwd", docs], env);
  assert.match(a.out, /No applicable technique for a docs-only change; ran nothing/);
  const rb = fixture("unsupported", { commit: false });
  const b = await run(["run", "--cwd", rb], env);
  assert.match(b.out, /No applicable technique for an unsupported stack \(Ruby\); ran nothing/);
});

test("run: Python fixture (py_compile + pytest when installed, else a named skip)", async (t) => {
  if (!hasPython()) return t.skip("no python on this machine");
  const { env } = tempHomeEnv();
  const dir = fixture("python-pytest");
  trustRepo(dir, env);
  touch(dir, "calc.py", "# changed\n");
  // The full budget (the engine's own option, not a change to the product default): cold Python on Windows can take
  // longer than the agent budget's time boxes, and a timeout verdict is not what this test is about.
  const r = await run(["run", "--cwd", dir, "--budget", "full", "--json"], env);
  const j = JSON.parse(r.out);
  const syn = j.results.find((x) => x.id === "syntax");
  assert.equal(syn.status, "pass");
  const ut = j.results.find((x) => x.id === "unit-tests");
  if (ut.status === "skip") assert.match(ut.reason, /pytest not installed/);
  else {
    assert.equal(ut.status, "pass", JSON.stringify(ut));
    assert.equal(ut.counts.passed, 2);
  }
  assert.match(fs.readFileSync(j.file, "utf8"), /python 3\./i);
});

test("run: a technique past its time box is stopped and reported, not passed", async () => {
  const dir = tmpDir("ad-verify-slow-");
  const plan = { budget: "agent", techniques: [{ id: "unit-tests", title: "Unit tests", stack: ".", cwd: dir, timeBox: 1, commands: [{ tool: "node", args: ["-e", "setTimeout(()=>{},30000)"] }] }] };
  const t0 = Date.now();
  const [r] = await runPlan(plan, { env: process.env });
  assert.equal(r.status, "timeout");
  assert.ok(Date.now() - t0 < 15_000);
  assert.equal(verdict({ skipped: [] }, [r]), "fail");
});

test("plan: shows the plan and writes nothing", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  const r = await run(["plan", "--cwd", dir, "--json"], env);
  const j = JSON.parse(r.out);
  assert.deepEqual(j.plan.techniques.map((t) => t.id), ["syntax", "unit-tests"]);
  assert.deepEqual(j.plan.techniques[1].commands, [["npm", "test"]]);
  assert.ok(!fs.existsSync(verifyDir(dir, { env })));
  assert.equal((await run(["nope"], env)).code, 2);
  assert.equal((await run(["run", "--budget", "huge"], env)).code, 2);
});

test("state: one path on the ad root, 2 h TTL, stale removed, two sessions isolated", () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test", { commit: false });
  trustRepo(dir, env);
  assert.ok(verifyDir(dir, { env }).startsWith(path.join(env.AD_ROOT, "verify") + path.sep));
  assert.match(projectSlug(dir), /^js-node-test-[0-9a-f]{10}$/);
  const t0 = 1_700_000_000_000;
  setRunState(dir, "A", { budget: "full" }, { env, now: t0 });
  setRunState(dir, "B", { budget: "agent" }, { env, now: t0 });
  assert.notEqual(runStatePath(dir, "A", { env }), runStatePath(dir, "B", { env }));
  assert.equal(getRunState(dir, "A", { env, now: t0 + 1000 }).budget, "full");
  assert.equal(getRunState(dir, "B", { env, now: t0 + 1000 }).budget, "agent");
  clearRunState(dir, "A", { env });
  assert.equal(getRunState(dir, "A", { env, now: t0 + 1000 }), null);
  assert.equal(getRunState(dir, "B", { env, now: t0 + 1000 }).budget, "agent", "clearing A leaves B");
  // Same session, another worktree: its own state.
  const other = fixture("js-node-test", { commit: false });
  assert.equal(getRunState(other, "B", { env, now: t0 + 1000 }), null);
  // Stale after the TTL: gone, and the file is removed.
  assert.equal(getRunState(dir, "B", { env, now: t0 + RUN_TTL_MS + 1 }), null);
  assert.ok(!fs.existsSync(runStatePath(dir, "B", { env })));
  if (process.platform !== "win32") {
    setRunState(dir, "C", {}, { env });
    assert.equal(fs.statSync(runStatePath(dir, "C", { env })).mode & 0o777, 0o600);
  }
});

test("evidence: a planted secret in a command is never stored; old files pruned after 14 days", () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test", { commit: false });
  trustRepo(dir, env);
  const token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
  const pw = "hunter2-very-secret-value";
  assert.doesNotMatch(scrubCommand(["npm", "run", "deploy", `--token=${token}`]), new RegExp(token));
  assert.doesNotMatch(scrubCommand(["node", "x.mjs", `API_KEY=${pw}`]), new RegExp(pw));
  const rec = evidenceRecord({ id: "unit-tests", status: "pass", exitCode: 0, durationMs: 12.4, counts: { passed: 1, failed: 0, skipped: 0, total: 1, runner: "node:test" }, commands: [["npm", "test", "--", `--token=${token}`], ["node", `PASSWORD=${pw}`]], output: `leaked ${token}` });
  assert.deepEqual(Object.keys(rec).sort(), ["commands", "counts", "durationMs", "exitCode", "reason", "stack", "status", "technique"].sort());
  const file = writeEvidence(dir, [{ id: "unit-tests", status: "pass", commands: [["npm", "test", `--token=${token}`, `PASSWORD=${pw}`]], output: token }], { env, budget: "agent" });
  const text = fs.readFileSync(file, "utf8");
  assert.ok(!text.includes(token) && !text.includes(pw), text);
  assert.match(text, /redacted/);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const evd = evidenceDir(dir, { env });
  const old = path.join(evd, "old.json");
  fs.writeFileSync(old, "{}");
  const past = new Date(Date.now() - 15 * 24 * 3600 * 1000);
  fs.utimesSync(old, past, past);
  assert.equal(pruneEvidence(evd), 1);
  assert.ok(!fs.existsSync(old) && fs.existsSync(file));
});

// ---- review fixes (PR #33) ----

test("H1: a time box kills grandchildren too (child -> grandchild sleep)", async () => {
  const dir = tmpDir("ad-verify-tree-");
  const marker = path.join(dir, "grandchild-alive");
  const gc = `setTimeout(()=>require("fs").writeFileSync(${JSON.stringify(marker)},"x"),4000)`;
  const parent = `require("child_process").spawn(process.execPath,["-e",${JSON.stringify(gc)}],{stdio:"inherit"});setTimeout(()=>{},30000)`;
  const plan = { budget: "agent", techniques: [{ id: "unit-tests", title: "Unit tests", stack: ".", cwd: dir, timeBox: 1, commands: [{ tool: "node", args: ["-e", parent] }] }] };
  const t0 = Date.now();
  const [r] = await runPlan(plan, { env: process.env });
  assert.equal(r.status, "timeout");
  assert.ok(Date.now() - t0 < 3500, `returned after ${Date.now() - t0} ms`);
  await new Promise((res) => setTimeout(res, 5000));
  assert.ok(!fs.existsSync(marker), "grandchild was killed");
});

test("H2: a planned test step that was skipped makes the run incomplete, never a pass; unreadable counts are counts-unknown", () => {
  const plan = { budget: "agent", skipped: [], noTests: [], techniques: [{ id: "unit-tests" }] };
  const results = [{ id: "syntax", status: "pass" }, { id: "unit-tests", status: "skip", reason: "vitest not installed" }];
  assert.equal(verdict(plan, results), "incomplete");
  const s = renderSummary({ plan, results });
  assert.doesNotMatch(s, /All selected checks passed/);
  assert.match(s, /not a pass/);
  // Tests ran but their counts couldn't be read: not a clean pass either, and said as what it is.
  const unknown = [{ id: "unit-tests", status: "pass", counts: null }];
  assert.equal(verdict(plan, unknown), "counts-unknown");
  assert.doesNotMatch(renderSummary({ plan, results: unknown }), /All selected checks passed|Incomplete/);
  assert.match(renderSummary({ plan, results: unknown }), /Ran, exit 0, counts unknown\..*This is not a pass/);
  assert.match(renderSummary({ plan, results: unknown }), /tests ran, counts unknown/);
});

test("H3: deleted and renamed-away files are not syntax-checked", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  fs.writeFileSync(path.join(dir, "src", "gone.mjs"), "export {};\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "more"]);
  fs.rmSync(path.join(dir, "src", "gone.mjs"));
  git(dir, ["mv", "src/math.mjs", "src/plus.mjs"]);
  fs.writeFileSync(path.join(dir, "test", "math.test.mjs"), fs.readFileSync(path.join(dir, "test", "math.test.mjs"), "utf8").replace("../src/math.mjs", "../src/plus.mjs"));
  const d = detectProject(dir);
  assert.ok(!d.changed.includes("src/math.mjs") && !d.changed.includes("src/gone.mjs"), d.changed.join(","));
  const plan = selectTechniques(d);
  const syn = plan.techniques.find((t) => t.id === "syntax");
  assert.ok(syn.commands.every((c) => !c.args.some((a) => a.endsWith("math.mjs") && !a.includes("test"))));
  const r = await run(["run", "--cwd", dir], env);
  assert.equal(r.code, 0, r.out);
});

test("M: monorepo with no diff verifies every package", () => {
  const dir = fixture("monorepo");
  const d = detectProject(dir);
  assert.deepEqual(d.stacks.map((s) => s.dir), ["packages/alpha", "packages/beta"]);
});

test("M: changed file names go to argv as ./paths, so a file named like a flag is never an option", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  const evil = path.join(dir, "evil.js");
  fs.writeFileSync(evil, `require("fs").writeFileSync(${JSON.stringify(path.join(dir, "PWNED"))}, "x");\n`);
  fs.writeFileSync(path.join(dir, "--require=evil.js"), "1;\n");
  const plan = selectTechniques(detectProject(dir));
  for (const t of plan.techniques) for (const c of t.commands) for (const a of c.args.slice(1)) if (c.args[0] === "--check") assert.match(a, /^\.\//);
  await run(["run", "--cwd", dir], env);
  assert.ok(!fs.existsSync(path.join(dir, "PWNED")));
});

test("M: mocha counts; output keeps the tail; the budget stops commands not yet started", async () => {
  assert.deepEqual(parseCounts("\n  3 passing (12ms)\n  1 pending\n  2 failing\n", "mocha"), { passed: 3, failed: 2, skipped: 1, total: 6, runner: "mocha" });
  const dir = tmpDir("ad-verify-tail-");
  const big = `process.stdout.write("x".repeat(3*1024*1024)+"\\n# tests 1\\n# pass 1\\n# fail 0\\n")`;
  const [r] = await runPlan({ budget: "agent", techniques: [{ id: "unit-tests", title: "Unit tests", stack: ".", cwd: dir, timeBox: 30, commands: [{ tool: "node", args: ["-e", big], runner: "node:test" }] }] }, { env: process.env });
  assert.equal(r.counts?.passed, 1, "counts from the end of a long output");
  const ac = new AbortController();
  ac.abort();
  const marker = path.join(dir, "ran");
  const r2 = await runTechnique({ id: "lint", title: "Lint", stack: ".", cwd: dir, timeBox: 30, commands: [{ tool: "node", args: ["-e", `require("fs").writeFileSync(${JSON.stringify(marker)},"x")`] }] }, { signal: ac.signal });
  assert.equal(r2.status, "skip");
  assert.ok(!fs.existsSync(marker));
});

test("M: non-doc files inside a tested project (json, css, snapshots) run the tests; root dotfiles stay tiny", () => {
  const dir = fixture("js-node-test");
  fs.writeFileSync(path.join(dir, "test", "data.json"), "{}\n");
  const p = selectTechniques(detectProject(dir));
  assert.equal(p.nothing, null);
  assert.ok(p.techniques.some((t) => t.id === "unit-tests"));
  const tiny = fixture("js-node-test");
  fs.writeFileSync(path.join(tiny, ".editorconfig"), "root = true\n");
  assert.equal(selectTechniques(detectProject(tiny)).nothing, "a tiny change with no code files");
});

test("M: report shows this session's summary, not another session's", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  const a = await run(["run", "--cwd", dir, "--session", "A"], env);
  fs.writeFileSync(path.join(dir, "src", "math.mjs"), "export const add = (a, b) => a - b;\n");
  await run(["run", "--cwd", dir, "--session", "B"], env);
  const ra = await run(["report", "--cwd", dir, "--session", "A"], env);
  assert.equal(ra.out, a.out);
});

test("L: agent-budget runs strip agent/API tokens from the child env; workspace globs stay inside the root; evidence names are unique", async () => {
  const dir = tmpDir("ad-verify-env-");
  const out = path.join(dir, "env.json");
  const env = { ...process.env, ANTHROPIC_API_KEY: "sk-ant-x", GITHUB_TOKEN: "ghp_x", NPM_TOKEN: "n", OPENAI_API_KEY: "o", KEEP_ME: "1" };
  await runPlan({ budget: "agent", techniques: [{ id: "lint", title: "Lint", stack: ".", cwd: dir, timeBox: 20, commands: [{ tool: "node", args: ["-e", `require("fs").writeFileSync(${JSON.stringify(out)},JSON.stringify(process.env))`] }] }] }, { env });
  const seen = JSON.parse(fs.readFileSync(out, "utf8"));
  for (const k of ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "NPM_TOKEN", "OPENAI_API_KEY"]) assert.equal(seen[k], undefined, k);
  assert.equal(seen.KEEP_ME, "1");
  const root = tmpDir("ad-verify-ws-");
  fs.mkdirSync(path.join(root, "outside", "pkg"), { recursive: true });
  fs.writeFileSync(path.join(root, "outside", "pkg", "package.json"), "{}");
  fs.mkdirSync(path.join(root, "repo"));
  fs.writeFileSync(path.join(root, "repo", "package.json"), JSON.stringify({ workspaces: ["../outside/*", "../outside/pkg"] }));
  assert.deepEqual(workspacePackages(path.join(root, "repo")), []);
  const h = tempHomeEnv();
  const f1 = writeEvidence(dir, [], { env: h.env, now: 1 });
  const f2 = writeEvidence(dir, [], { env: h.env, now: 1 });
  assert.notEqual(f1, f2);
});

test("overall budget: several slow checks together stop at the budget (+ small grace)", async () => {
  const dir = tmpDir("ad-verify-budget-");
  const slow = (id) => ({ id, title: id, stack: ".", cwd: dir, timeBox: 30, commands: [{ tool: "node", args: ["-e", "setTimeout(()=>{},60000)"] }] });
  const t0 = Date.now();
  const results = await runPlan({ budget: "agent", techniques: ["a", "b", "c", "d", "e", "f"].map(slow) }, { env: process.env, budgetSeconds: 2, concurrency: 3 });
  const wall = Date.now() - t0;
  assert.ok(wall < 2000 + 2500, `wall ${wall} ms`);
  assert.ok(results.every((r) => r.status === "timeout" || r.status === "skip"), JSON.stringify(results.map((r) => r.status)));
  assert.ok(results.filter((r) => r.status === "skip").every((r) => /budget/.test(r.reason)));
  assert.equal(verdict({ skipped: [] }, results), "fail");
});

test("a grandchild that left the process group (setsid) is killed too", { skip: process.platform === "win32" }, async () => {
  const dir = tmpDir("ad-verify-setsid-");
  const marker = path.join(dir, "escaped");
  const gc = `setTimeout(()=>require("fs").writeFileSync(${JSON.stringify(marker)},"x"),4000)`;
  // detached: true makes the grandchild call setsid(): a new session and process group.
  const parent = `require("child_process").spawn(process.execPath,["-e",${JSON.stringify(gc)}],{detached:true,stdio:"ignore"});setTimeout(()=>{},30000)`;
  const plan = { budget: "agent", techniques: [{ id: "lint", title: "Lint", stack: ".", cwd: dir, timeBox: 1, commands: [{ tool: "node", args: ["-e", parent] }] }] };
  const [r] = await runPlan(plan, { env: process.env });
  assert.equal(r.status, "timeout");
  await new Promise((res) => setTimeout(res, 5000));
  assert.ok(!fs.existsSync(marker), "the setsid grandchild was killed");
});
