// Shared by the real-toolchain verify tests (one file per language, so each runs in its own
// process and a slow first build of one toolchain never eats another's time limit).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fixture, tmpDir, trustRepo } from "./verify-fixtures.mjs";
import { outsideRunnerEnv } from "./child-env.mjs";
import { detectProject } from "../src/verify/detect.mjs";
import { selectTechniques } from "../src/verify/select.mjs";
import { mavenViaJava, runPlan, resolveTool } from "../src/verify/run.mjs";
import { verdict } from "../src/verify/summary.mjs";
import { verifyMain } from "../src/verify/cli.mjs";

// Which toolchains this machine has, by the engine's own probe. The test output names them.
const probed = new Map();
// (Windows: Maven's mvn.cmd counts: the engine starts it as java on its classworlds jar.)
const haveOne = (t) => (probed.has(t) ? probed.get(t) : (probed.set(t, Boolean(resolveTool(t) || (t === "mvn" && mavenViaJava(process.cwd(), [])))), probed.get(t)));
export const have = (...tools) => tools.every(haveOne);
export const TOOLCHAINS = [
  { lang: "Go", fixture: "go-module", tools: ["go"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "go", break: ["calc.go", "return a + b", "return a - b"] },
  { lang: "Rust", fixture: "rust-crate", tools: ["cargo"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "cargo", break: ["src/lib.rs", "a + b", "a - b"] },
  { lang: "Maven", fixture: "maven-project", tools: ["java", "mvn"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "maven", jvm: true, break: ["src/main/java/example/Calc.java", "return a + b;", "return a - b;"] },
  { lang: "Gradle", fixture: "gradle-project", tools: ["java", "gradle"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "gradle", jvm: true, break: ["src/main/java/example/Calc.java", "return a + b;", "return a - b;"] },
];


// Registers the "real <lang>" test for one entry of TOOLCHAINS.
export function realToolchainTest(lang) {
  const tc = TOOLCHAINS.find((x) => x.lang === lang);
  const present = have(...tc.tools);
  test(`real ${tc.lang}: the fixture passes with counts, then a broken change fails`, { skip: present ? false : `${tc.tools.join("+")} not installed here`, timeout: 175_000 }, async (t) => {
    t.diagnostic(`${tc.lang}: toolchain found, ran`);
    // The tools keep their own caches in the real HOME (read through keepToolCaches); the engine's state and HOME are temp.
    const home = tmpDir("ad-real-state-");
    const env = outsideRunnerEnv({ home, keepToolCaches: true, extra: { AD_ROOT: path.join(home, ".agent-daemon"), GOTOOLCHAIN: "local" } });
    const dir = fixture(tc.fixture);
    const plan = selectTechniques(detectProject(dir), { budget: "full" });
    for (const x of plan.techniques) x.timeBox = Math.min(x.timeBox, 150);
    // The first Maven or Gradle run fetches the project's plugins and test libraries: an
    // environment that can't (no network, slow) is not a failure of the engine.
    const environmental = (r) => tc.jvm && (r.status === "timeout" || r.cause === "network");
    const unit = (rs) => rs.find((r) => r.id === "unit-tests");
    let results = await runPlan(plan, { env, concurrency: 1 });
    if (environmental(unit(results))) return t.skip(`${tc.lang}: ${unit(results).status} (${unit(results).cause ?? unit(results).reason}): the build could not fetch its libraries here`);
    assert.equal(unit(results).status, "pass", JSON.stringify(unit(results)));
    assert.deepEqual({ ...unit(results).counts, runner: undefined }, { ...tc.expect, runner: undefined }, JSON.stringify(unit(results).counts));
    assert.equal(unit(results).counts.runner, tc.runner);
    assert.equal(unit(results).exitCode, 0);
    for (const s of results.filter((r) => r.id === "static")) assert.ok(["pass", "skip"].includes(s.status), JSON.stringify(s));
    assert.equal(verdict(plan, results), "pass");
    // now a change that breaks the code under test
    const [file, from, to] = tc.break;
    const f = path.join(dir, file);
    const src = fs.readFileSync(f, "utf8");
    assert.ok(src.includes(from), `${file} holds ${from}`);
    fs.writeFileSync(f, src.replace(from, to));
    results = await runPlan(selectTechniques(detectProject(dir), { budget: "full" }), { env, concurrency: 1 });
    assert.equal(unit(results).status, "fail", JSON.stringify(unit(results)));
    assert.ok(unit(results).counts.failed >= 1, JSON.stringify(unit(results).counts));
    assert.notEqual(unit(results).exitCode, 0);
    assert.equal(verdict(plan, results), "fail");
  });
}

// The command-line run over Go and Rust.
export function realCliTest() {
  test("real Go and Rust through the command line: verdict, evidence and the tools line", { skip: have("go") || have("cargo") ? false : "neither go nor cargo is installed here", timeout: 175_000 }, async (t) => {
    for (const [name, tool] of [["go-module", "go"], ["rust-crate", "cargo"]]) {
      if (!have(tool)) continue;
      t.diagnostic(`${tool}: verify run through the CLI`);
      const dir = fixture(name);
      const home = tmpDir("ad-cli-state-");
      const env = outsideRunnerEnv({ home, keepToolCaches: true, extra: { AD_ROOT: path.join(home, ".agent-daemon"), GOTOOLCHAIN: "local" } });
      trustRepo(dir, env);
      const lines = [];
      const code = await verifyMain(["run", "--cwd", dir, "--budget", "full", "--json", "--session", "langs"], { out: (l) => lines.push(l), err: () => {}, env });
      const j = JSON.parse(lines.join("\n"));
      assert.equal(code, 0, lines.join("\n"));
      assert.equal(j.verdict, "pass");
      assert.ok(j.results.some((r) => r.id === "unit-tests" && r.status === "pass" && r.counts.total === 3));
    }
  });
}
