// Go, Rust and Java/Kotlin in the verify engine (P3): detection and scoping, the commands
// each stack gets, the count parsers, a toolchain that is not installed, and (where the
// toolchain is installed) the real tools on tiny fixture projects.
//
// Most of it needs no toolchain: a stand-in tool prints what the real one prints. The
// "real" tests at the end skip cleanly when go, cargo, java+mvn or gradle is missing, and
// say in the test output which ones ran.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fixture, tempHomeEnv, cleanup, tmpDir } from "../testkit/verify-fixtures.mjs";
import { detectProject } from "../src/verify/detect.mjs";
import { selectTechniques, classifyPath } from "../src/verify/select.mjs";
import { childEnv, mavenViaJava, parseCounts, createGoCounter, readJvmReports, runTechnique, runPlan, resolveTool, probeArgs, gradleWrapperDist, gradleDistCached, SETUP_HINTS } from "../src/verify/run.mjs";
import { renderSummary, verdict } from "../src/verify/summary.mjs";
import { classifyCause, CAUSES, isCause } from "../src/verify/causes.mjs";
import { evidenceRecord } from "../src/verify/evidence.mjs";
import { verifyMain } from "../src/verify/cli.mjs";

after(cleanup);

const stacksOf = (d) => d.stacks.map((s) => `${s.kind}:${s.dir}`);
const planFor = (dir, changed, budget = "full") => selectTechniques(detectProject(dir, { changed }), { budget });
const cmdLines = (plan) => plan.techniques.flatMap((t) => t.commands.map((c) => [t.id, t.stack, c.tool, ...c.args].join(" ")));

// ---------------------------------------------------------------- count parsers

const GO_JSON = [
  '{"Action":"start","Package":"example.com/calc"}',
  '{"Action":"run","Package":"example.com/calc","Test":"TestAdd"}',
  '{"Action":"output","Package":"example.com/calc","Test":"TestAdd","Output":"=== RUN   TestAdd\\n"}',
  '{"Action":"pass","Package":"example.com/calc","Test":"TestAdd","Elapsed":0}',
  '{"Action":"run","Package":"example.com/calc","Test":"TestAddNegative"}',
  '{"Action":"fail","Package":"example.com/calc","Test":"TestAddNegative","Elapsed":0}',
  '{"Action":"skip","Package":"example.com/calc","Test":"TestLater","Elapsed":0}',
  "stray line that is not json",
  '{"Action":"fail","Package":"example.com/calc","Elapsed":0.01}',
  "FAIL\texample.com/calc\t0.01s",
].join("\n");

test("parseCounts: go test -json counts each test's last event; stray lines are ignored", () => {
  assert.deepEqual(parseCounts(GO_JSON, "go"), { passed: 1, failed: 1, skipped: 1, total: 3, runner: "go" });
  // a subtest counts as a test; a rerun of the same test counts once
  const sub = ['{"Action":"pass","Package":"p","Test":"TestA/one"}', '{"Action":"pass","Package":"p","Test":"TestA"}', '{"Action":"fail","Package":"p","Test":"TestB"}', '{"Action":"pass","Package":"p","Test":"TestB"}'].join("\n");
  assert.deepEqual(parseCounts(sub, "go"), { passed: 3, failed: 0, skipped: 0, total: 3, runner: "go" });
  // a build failure: events but no test
  assert.deepEqual(parseCounts('{"Action":"fail","Package":"p"}\nFAIL p [build failed]\n', "go"), { passed: 0, failed: 0, skipped: 0, total: 0, runner: "go" });
  assert.equal(parseCounts("ok  \texample.com/calc\t0.003s\n", "go"), null, "plain go test output has no per-test counts");
});

test("createGoCounter: the same counts however the stream is cut", () => {
  for (const size of [1, 7, 64, 100000]) {
    const c = createGoCounter();
    for (let i = 0; i < GO_JSON.length; i += size) c.push(GO_JSON.slice(i, i + size));
    assert.deepEqual(c.result(), { passed: 1, failed: 1, skipped: 1, total: 3 }, `chunks of ${size}`);
  }
  assert.equal(createGoCounter().result(), null);
});

test("parseCounts: cargo test sums one line per test binary, doc tests included", () => {
  const ok = [
    "running 2 tests", "test adds ... ok", "test later ... ignored", "",
    "test result: ok. 1 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s", "",
    "     Running tests/integration.rs (target/debug/deps/integration-1a2b3c)", "running 1 test", "test adds_negatives ... ok", "",
    "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s", "",
    "   Doc-tests calc", "running 0 tests", "",
    "test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s",
  ].join("\n");
  assert.deepEqual(parseCounts(ok, "cargo"), { passed: 2, failed: 0, skipped: 1, total: 3, runner: "cargo" });
  assert.deepEqual(parseCounts("test result: FAILED. 1 passed; 2 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s\n", "cargo"), { passed: 1, failed: 2, skipped: 0, total: 3, runner: "cargo" });
  assert.equal(parseCounts("error[E0425]: cannot find value `x` in this scope\n", "cargo"), null);
});

test("parseCounts: Maven's totals (not the per-class lines) and Gradle's failure line", () => {
  const mvn = ["[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.05 s - in example.CalcTest", "[INFO] Results:", "[WARNING] Tests run: 3, Failures: 0, Errors: 0, Skipped: 1", ""].join("\n");
  assert.deepEqual(parseCounts(mvn, "maven"), { passed: 2, failed: 0, skipped: 1, total: 3, runner: "maven" });
  assert.deepEqual(parseCounts("[ERROR] Tests run: 3, Failures: 1, Errors: 1, Skipped: 0\n", "maven"), { passed: 1, failed: 2, skipped: 0, total: 3, runner: "maven" });
  assert.deepEqual(parseCounts("5 tests completed, 1 failed, 1 skipped\n", "gradle"), { passed: 3, failed: 1, skipped: 1, total: 5, runner: "gradle" });
  assert.deepEqual(parseCounts("2 tests completed, 1 failed\n", "gradle"), { passed: 1, failed: 1, skipped: 0, total: 2, runner: "gradle" });
});

test("readJvmReports: the XML a test task wrote after the run started, in the project and its modules", () => {
  const dir = tmpDir("ad-jvm-reports-");
  const xml = (t, f, e, s) => `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="x" tests="${t}" errors="${e}" skipped="${s}" failures="${f}" time="0.1">\n<testcase name="a"/></testsuite>\n`;
  const put = (rel, text, ageMs = 0) => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
    const t = new Date(Date.now() - ageMs);
    fs.utimesSync(f, t, t);
  };
  put("core/target/surefire-reports/TEST-a.xml", xml(3, 0, 0, 1));
  put("web/target/surefire-reports/TEST-b.xml", xml(4, 1, 1, 0));
  put("web/target/surefire-reports/TEST-old.xml", xml(50, 0, 0, 0), 3_600_000);
  put("build/test-results/test/TEST-g.xml", xml(6, 0, 0, 2));
  put("build/test-results/integrationTest/TEST-i.xml", xml(9, 0, 0, 0));
  const since = Date.now() - 60_000;
  assert.deepEqual(readJvmReports(dir, "maven", since), { passed: 2 + 2, failed: 2, skipped: 1, total: 7, runner: "maven" });
  assert.deepEqual(readJvmReports(dir, "gradle", since), { passed: 4, failed: 0, skipped: 2, total: 6, runner: "gradle" });
  assert.equal(readJvmReports(dir, "maven", Date.now() + 60_000), null, "nothing newer than the run's start");
  assert.equal(readJvmReports(tmpDir("ad-jvm-none-"), "gradle", 0), null);
});

test("probe arguments: go and java don't take --version", () => {
  assert.deepEqual(probeArgs("go"), ["version"]);
  assert.deepEqual(probeArgs("java"), ["-version"]);
  for (const t of ["cargo", "mvn", "gradle", "python"]) assert.deepEqual(probeArgs(t), ["--version"]);
});

// ---------------------------------------------------------------- why a check failed

test("classifyCause: a fixed list of reasons, nothing of the output leaves", () => {
  const cases = {
    "service-down": ["dial tcp 127.0.0.1:5432: connect: connection refused", "Error: connect ECONNREFUSED 127.0.0.1:6379", "psycopg2.OperationalError: could not connect to server"],
    "port-in-use": ["Error: listen EADDRINUSE: address already in use :::3000"],
    "missing-env": ["Error: environment variable DATABASE_URL is not set", "KeyError: 'STRIPE_KEY'"],
    "missing-config": ["ESLint couldn't find a configuration file.", "error: could not find clippy config file"],
    "missing-dependency": ["Error: Cannot find module 'left-pad'", "ModuleNotFoundError: No module named 'requests'", "error: no matching package named `serde_x` found"],
    network: ["getaddrinfo ENOTFOUND registry.npmjs.org", "Could not transfer artifact org.x:y:pom:1 from/to central"],
    permission: ["EACCES: permission denied, open '/x'"],
    "compile-error": ["error[E0425]: cannot find value `x`", "[ERROR] COMPILATION ERROR :"],
  };
  for (const [want, outs] of Object.entries(cases)) for (const o of outs) assert.equal(classifyCause(`...\n${o}\n...`), want, o);
  assert.equal(classifyCause("--- FAIL: TestAdd (0.00s)\n    calc_test.go:9: bad"), null);
  assert.equal(classifyCause(""), null);
  assert.equal(classifyCause("\u001b[31mError: connect ECONNREFUSED\u001b[0m"), "service-down");
  for (const c of Object.keys(CAUSES)) assert.ok(isCause(c));
  assert.ok(!isCause("../../etc/passwd") && !isCause("toString") && !isCause(undefined));
  // evidence keeps a code from the list and nothing else
  assert.equal(evidenceRecord({ id: "unit-tests", stack: ".", status: "fail", cause: "service-down" }).cause, "service-down");
  assert.equal("cause" in evidenceRecord({ id: "unit-tests", stack: ".", status: "fail", cause: "password=hunter2 refused" }), false);
});

// ---------------------------------------------------------------- detect

test("detect: Go, Rust, Maven and Gradle projects are stacks now, not 'unsupported'", () => {
  const f = (n) => detectProject(fixture(n, { commit: false }), { changed: null });
  assert.deepEqual(stacksOf(f("go-module")), ["go:."]);
  assert.deepEqual(stacksOf(f("rust-crate")), ["rust:."]);
  assert.deepEqual(stacksOf(f("maven-project")), ["maven:."]);
  assert.deepEqual(stacksOf(f("gradle-project")), ["gradle:."]);
  for (const n of ["go-module", "rust-crate", "maven-project", "gradle-project"]) {
    const d = f(n);
    assert.deepEqual(d.unsupported, [], n);
    assert.equal(d.stacks[0].hasTests, true, n);
  }
  assert.equal(f("go-module").stacks[0].name, "example.com/calc");
  assert.equal(f("rust-crate").stacks[0].name, "calc");
  assert.equal(f("maven-project").stacks[0].name, "calc");
  // a Ruby project that also holds Go: Go is checked, Ruby is named as unsupported
  const mixed = tmpDir("ad-mixed-");
  fs.writeFileSync(path.join(mixed, "Gemfile"), 'source "https://rubygems.org"\n');
  fs.writeFileSync(path.join(mixed, "go.mod"), "module example.com/m\n\ngo 1.18\n");
  fs.writeFileSync(path.join(mixed, "m_test.go"), "package m\n");
  const d = detectProject(mixed, { changed: null });
  assert.deepEqual(stacksOf(d), ["go:."]);
  assert.deepEqual(d.unsupported, ["Ruby"]);
});

test("detect: Kotlin is named, a project without tests says so, an Android folder in a JS app is not built", () => {
  const kt = tmpDir("ad-kotlin-");
  fs.mkdirSync(path.join(kt, "src/main/kotlin"), { recursive: true });
  fs.mkdirSync(path.join(kt, "src/test/kotlin"), { recursive: true });
  fs.writeFileSync(path.join(kt, "build.gradle.kts"), "plugins { kotlin(\"jvm\") version \"1.9.0\" }\n");
  fs.writeFileSync(path.join(kt, "src/main/kotlin/A.kt"), "class A\n");
  fs.writeFileSync(path.join(kt, "src/test/kotlin/ATest.kt"), "class ATest\n");
  const s = detectProject(kt, { changed: null }).stacks[0];
  assert.equal(s.kind, "gradle");
  assert.equal(s.lang, "Kotlin");
  assert.equal(s.hasTests, true);
  const none = tmpDir("ad-notests-");
  fs.writeFileSync(path.join(none, "go.mod"), "module example.com/n\n\ngo 1.18\n");
  fs.writeFileSync(path.join(none, "n.go"), "package n\n");
  const p = selectTechniques(detectProject(none, { changed: null }), { budget: "full" });
  assert.deepEqual(p.noTests, ["."]);
  assert.ok(p.skipped.some((x) => x.id === "unit-tests" && /no tests found/.test(x.reason)));
  const rn = tmpDir("ad-rn-");
  fs.mkdirSync(path.join(rn, "android"), { recursive: true });
  fs.writeFileSync(path.join(rn, "android/build.gradle"), "// android\n");
  fs.writeFileSync(path.join(rn, "package.json"), JSON.stringify({ name: "app", scripts: { test: "node --test" } }));
  assert.deepEqual(stacksOf(detectProject(rn, { changed: null })), ["js:."]);
});

test("detect: Go modules are scoped by the diff, and a change that is not Go leaves them alone", () => {
  const dir = fixture("go-multi", { commit: false });
  assert.deepEqual(stacksOf(detectProject(dir, { changed: null })), ["go:services/api", "go:services/worker"]);
  const d = detectProject(dir, { changed: ["services/api/api.go"] });
  assert.deepEqual(stacksOf(d), ["go:services/api"]);
  assert.deepEqual(d.untouched.map((s) => s.dir), ["services/worker"]);
  assert.deepEqual(stacksOf(detectProject(dir, { changed: ["services/worker/go.mod", "services/api/api_test.go"] })), ["go:services/api", "go:services/worker"]);
  assert.deepEqual(stacksOf(detectProject(dir, { changed: ["README.md"] })), []);
  const plan = planFor(dir, ["services/api/api.go"]);
  assert.deepEqual(cmdLines(plan), ["unit-tests services/api go test -json ./...", "static services/api go vet ./..."]);
  assert.ok(plan.techniques.every((t) => t.cwd.endsWith(path.join("services", "api")) && /example\.com\/api: touched by the diff/.test(t.reason)));
  assert.ok(plan.skipped.some((x) => x.stack === "services/worker" && /not touched/.test(x.reason)));
});

test("select: Rust runs cargo test, scoped to the touched crates of a workspace; clippy follows", () => {
  const dir = fixture("rust-workspace", { commit: false });
  assert.deepEqual(cmdLines(planFor(dir, ["crates/core/src/lib.rs"])), ["unit-tests . cargo test -p core-lib", "static . cargo clippy -p core-lib"]);
  assert.deepEqual(cmdLines(planFor(dir, ["crates/core/src/lib.rs", "crates/cli/src/lib.rs"])).slice(0, 1), ["unit-tests . cargo test -p cli-lib -p core-lib"]);
  assert.deepEqual(cmdLines(planFor(dir, ["Cargo.toml"])), ["unit-tests . cargo test", "static . cargo clippy"], "a workspace-level change checks it all");
  assert.deepEqual(cmdLines(planFor(dir, ["crates/core/src/lib.rs", "Cargo.lock"])), ["unit-tests . cargo test", "static . cargo clippy"]);
  const plan = planFor(dir, ["crates/core/src/lib.rs"]);
  assert.match(plan.techniques[0].reason, /crates core-lib \(touched by the diff\)/);
  const clippy = plan.techniques.find((t) => t.id === "static").commands[0];
  assert.deepEqual(clippy.probe, ["clippy", "--version"], "clippy only where installed");
  // the agent budget (60 s) has room for the tests, not for clippy after them
  const agent = planFor(fixture("rust-crate", { commit: false }), null, "agent");
  assert.deepEqual(agent.techniques.map((t) => t.id), ["unit-tests"]);
  assert.ok(agent.skipped.some((x) => x.id === "static" && x.budget));
  assert.deepEqual(cmdLines(planFor(fixture("rust-crate", { commit: false }), null)), ["unit-tests . cargo test", "static . cargo clippy"]);
});

test("select: Maven runs mvn -q test, only the touched modules (with what they need)", () => {
  const dir = fixture("maven-multi", { commit: false });
  assert.deepEqual(cmdLines(planFor(dir, ["core/src/main/java/example/core.java"])), ["unit-tests . mvn -q test -pl core -am"]);
  assert.deepEqual(cmdLines(planFor(dir, ["web/src/main/java/example/web.java", "core/src/test/java/example/coreTest.java"])), ["unit-tests . mvn -q test -pl core,web -am"]);
  assert.deepEqual(cmdLines(planFor(dir, ["pom.xml"])), ["unit-tests . mvn -q test"], "the parent pom changed: all of it");
  assert.deepEqual(cmdLines(planFor(dir, null)), ["unit-tests . mvn -q test"]);
  assert.deepEqual(detectProject(dir, { changed: ["README.md"] }).stacks, []);
  assert.deepEqual(cmdLines(planFor(fixture("maven-project", { commit: false }), null)), ["unit-tests . mvn -q test"]);
});

test("select: Gradle prefers the project's wrapper, scopes to touched subprojects, always reruns the tests", () => {
  const dir = fixture("gradle-multi", { commit: false });
  assert.deepEqual(cmdLines(planFor(dir, ["web/src/main/java/example/web.java"])), ["unit-tests . gradle :web:cleanTest :web:test --no-daemon -Porg.gradle.java.installations.auto-download=false"]);
  assert.deepEqual(cmdLines(planFor(dir, ["web/src/main/java/example/web.java", "core/build.gradle"])), ["unit-tests . gradle :core:cleanTest :core:test :web:cleanTest :web:test --no-daemon -Porg.gradle.java.installations.auto-download=false"]);
  assert.deepEqual(cmdLines(planFor(dir, ["build.gradle"])), ["unit-tests . gradle cleanTest test --no-daemon -Porg.gradle.java.installations.auto-download=false"]);
  const wrapped = fixture("gradle-project", { commit: false });
  fs.mkdirSync(path.join(wrapped, "gradle/wrapper"), { recursive: true });
  fs.writeFileSync(path.join(wrapped, "gradlew"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(wrapped, "gradle/wrapper/gradle-wrapper.jar"), "jar");
  const c = planFor(wrapped, null).techniques[0].commands[0];
  assert.equal(c.tool, "./gradlew");
  assert.equal(c.wrapper, "gradle");
});

test("select: every command is argv strings, a bare tool name, and the changed files are the only variable part", () => {
  for (const [name, changed] of [["go-module", null], ["rust-crate", null], ["maven-project", null], ["gradle-project", null], ["go-multi", null], ["rust-workspace", null], ["maven-multi", null], ["gradle-multi", null]]) {
    const plan = planFor(fixture(name, { commit: false }), changed);
    assert.ok(plan.techniques.length, name);
    for (const t of plan.techniques) for (const c of t.commands) {
      assert.match(c.tool, /^(\.\/gradlew|go|cargo|mvn|gradle)$/, name);
      assert.ok(Array.isArray(c.args) && c.args.every((a) => typeof a === "string"), name);
      assert.ok(c.args.every((a) => !/[;&|<>`$\n]/.test(a)), `${name}: no shell syntax in ${c.args}`);
    }
  }
  assert.equal(classifyPath("services/api/api_test.go"), "test");
  assert.equal(classifyPath("crates/core/tests/it.rs"), "test");
  assert.equal(classifyPath("core/src/test/java/example/CoreTest.java"), "test");
  assert.equal(classifyPath("core/src/main/java/example/Core.java"), "code");
  assert.equal(classifyPath("src/lib.rs"), "code");
  assert.equal(classifyPath("main.go"), "code");
  assert.equal(classifyPath("go.mod"), "other");
});

// ---------------------------------------------------------------- run, with stand-in tools

const standIn = () => {
  const dir = tmpDir("ad-fake-tools-");
  const js = path.join(dir, "fake-tool.mjs");
  fs.writeFileSync(
    js,
    `import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
const e = process.env;
if (args[0] === "clippy" && args[1] === "--version") process.exit(e.FAKE_NO_CLIPPY ? 1 : 0);
if (e.FAKE_LOG) fs.appendFileSync(e.FAKE_LOG, JSON.stringify(args) + "\\n");
if (e.FAKE_REPORT) {
  const r = JSON.parse(e.FAKE_REPORT);
  fs.mkdirSync(path.dirname(r.file), { recursive: true });
  fs.writeFileSync(r.file, r.xml);
}
if (e.FAKE_OUT) process.stdout.write(fs.readFileSync(e.FAKE_OUT, "utf8"));
process.exit(Number(e.FAKE_EXIT || 0));
`
  );
  const out = path.join(dir, "out.txt");
  const log = path.join(dir, "log.jsonl");
  return {
    dir,
    log,
    resolve: (present) => (tool) => (present.includes(tool) ? { cmd: process.execPath, prefix: [js] } : null),
    env: (text, exit = 0, extra = {}) => {
      fs.writeFileSync(out, text);
      fs.rmSync(log, { force: true });
      return { ...tempHomeEnv().env, FAKE_OUT: out, FAKE_EXIT: String(exit), FAKE_LOG: log, ...extra };
    },
    calls: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []),
  };
};

const technique = (dir, id, changed = null) => {
  const plan = planFor(dir, changed);
  const t = plan.techniques.find((x) => x.id === id);
  assert.ok(t, `a ${id} technique in ${cmdLines(plan)}`);
  return { plan, t };
};

test("run: go test -json gives counts; a failure that says 'connection refused' is a service-down cause", async () => {
  const fake = standIn();
  const dir = fixture("go-module", { commit: false });
  const { t } = technique(dir, "unit-tests");
  const goPass = ['{"Action":"pass","Package":"p","Test":"TestAdd"}', '{"Action":"pass","Package":"p","Test":"TestAddNegative"}', '{"Action":"skip","Package":"p","Test":"TestLater"}', '{"Action":"pass","Package":"p"}'].join("\n") + "\n";
  const pass = await runTechnique(t, { env: fake.env(goPass, 0), resolve: fake.resolve(["go"]) });
  assert.equal(pass.status, "pass");
  assert.deepEqual(pass.counts, { passed: 2, failed: 0, skipped: 1, total: 3, runner: "go" });
  assert.deepEqual(pass.commands, [["go", "test", "-json", "./..."]]);
  assert.equal(pass.counts.runner, "go");
  assert.deepEqual(fake.calls(), [["test", "-json", "./..."]]);
  const down = "{\"Action\":\"output\",\"Package\":\"x\",\"Test\":\"TestDb\",\"Output\":\"dial tcp 127.0.0.1:5432: connect: connection refused\\n\"}\n{\"Action\":\"fail\",\"Package\":\"x\",\"Test\":\"TestDb\"}\n";
  const fail = await runTechnique(t, { env: fake.env(down, 1), resolve: fake.resolve(["go"]) });
  assert.equal(fail.status, "fail");
  assert.equal(fail.cause, "service-down");
  assert.deepEqual(fail.counts && [fail.counts.failed, fail.counts.passed], [1, 0]);
  assert.equal(JSON.stringify(fail).includes("5432"), false, "none of the output is carried in the result");
  // exit 0 with no tests found is never a pass
  const none = await runTechnique(t, { env: fake.env('{"Action":"pass","Package":"x"}\n', 0), resolve: fake.resolve(["go"]) });
  assert.equal(none.status, "fail");
  assert.match(none.reason, /no tests/);
});

test("run: Go, Rust and Java toolchains that are not installed are not-set-up, with the step for the user's OK, never a pass", async () => {
  const fake = standIn();
  for (const [name, tool] of [["go-module", "go"], ["rust-crate", "cargo"], ["maven-project", "mvn"]]) {
    const dir = fixture(name, { commit: false });
    const { plan, t } = technique(dir, "unit-tests");
    const r = await runTechnique(t, { env: fake.env("", 0), resolve: fake.resolve([]) });
    assert.equal(r.status, "not-set-up", name);
    assert.match(r.reason, new RegExp(`${tool} not found`));
    assert.equal(r.setup, SETUP_HINTS[tool]);
    assert.deepEqual(fake.calls(), [], "nothing was started");
    assert.equal(verdict(plan, [r]), "incomplete");
    const text = renderSummary({ plan, results: [r], detection: { root: dir } });
    assert.match(text, /NOT-SET-UP Unit tests/);
    assert.match(text, /to set up \(needs your OK\): /);
    assert.match(text, /Ask the user before installing anything/);
    assert.match(text, /\*\*Incomplete/);
  }
  // none of the set-up steps downloads or installs by itself: they are text
  for (const h of Object.values(SETUP_HINTS)) assert.match(h, /^(install|run)/);
});

test("run: cargo test counts, scoped to the crate; clippy is skipped (not a failure) where it isn't installed", async () => {
  const fake = standIn();
  const dir = fixture("rust-workspace", { commit: false });
  const { plan } = technique(dir, "unit-tests", ["crates/core/src/lib.rs"]);
  const out = "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n";
  const results = await runPlan({ ...plan, budget: "full" }, { env: fake.env(out, 0, { FAKE_NO_CLIPPY: "1" }), resolve: fake.resolve(["cargo"]), concurrency: 1 });
  const unit = results.find((r) => r.id === "unit-tests");
  const stat = results.find((r) => r.id === "static");
  assert.equal(unit.status, "pass");
  assert.deepEqual(unit.counts, { passed: 1, failed: 0, skipped: 0, total: 1, runner: "cargo" });
  assert.equal(stat.status, "skip");
  assert.match(stat.reason, /clippy not installed/);
  assert.deepEqual(fake.calls(), [["test", "-p", "core-lib"]]);
  assert.equal(verdict(plan, results), "pass", "an optional linter that isn't installed doesn't make the run incomplete");
  const withClippy = await runPlan({ ...plan, budget: "full" }, { env: fake.env(out, 0), resolve: fake.resolve(["cargo"]), concurrency: 1 });
  assert.equal(withClippy.find((r) => r.id === "static").status, "pass");
  assert.deepEqual(fake.calls().map((a) => a[0]).sort(), ["clippy", "test"]);
});

test("run: a passing `mvn -q` prints nothing, so the counts come from the surefire reports it just wrote", async () => {
  const fake = standIn();
  const dir = fixture("maven-project", { commit: false });
  const { plan, t } = technique(dir, "unit-tests");
  const report = (n) => JSON.stringify({ file: path.join(dir, "target", "surefire-reports", `TEST-${n}.xml`), xml: '<testsuite name="x" tests="3" errors="0" skipped="1" failures="0"></testsuite>' });
  const r = await runTechnique(t, { env: fake.env("", 0, { FAKE_REPORT: report("CalcTest") }), resolve: fake.resolve(["mvn"]) });
  assert.equal(r.status, "pass");
  assert.deepEqual(r.counts, { passed: 2, failed: 0, skipped: 1, total: 3, runner: "maven" });
  assert.deepEqual(fake.calls(), [["-q", "test"]]);
  assert.equal(verdict(plan, [r]), "pass");
  // a report left over from an earlier run is not this run's
  const stale = path.join(dir, "target", "surefire-reports", "TEST-old.xml");
  fs.mkdirSync(path.dirname(stale), { recursive: true });
  fs.writeFileSync(stale, '<testsuite name="old" tests="40" errors="0" skipped="0" failures="0"></testsuite>');
  const old = new Date(Date.now() - 3_600_000);
  fs.utimesSync(stale, old, old);
  fs.rmSync(path.join(dir, "target", "surefire-reports", "TEST-CalcTest.xml"), { force: true });
  const r2 = await runTechnique(t, { env: fake.env("", 0), resolve: fake.resolve(["mvn"]) });
  assert.equal(r2.counts, null);
  assert.equal(verdict(plan, [r2]), "counts-unknown", "tests that ran with no readable counts are not a pass (and say so)");
  const bad = await runTechnique(t, { env: fake.env("[ERROR] Tests run: 3, Failures: 1, Errors: 0, Skipped: 0\n", 1), resolve: fake.resolve(["mvn"]) });
  assert.equal(bad.status, "fail");
  assert.equal(bad.counts.failed, 1);
});

test("run: a Gradle wrapper runs only when its distribution is already cached; otherwise an installed gradle; otherwise not-set-up", async () => {
  const fake = standIn();
  const dir = fixture("gradle-project", { commit: false });
  fs.mkdirSync(path.join(dir, "gradle/wrapper"), { recursive: true });
  fs.writeFileSync(path.join(dir, "gradlew"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(dir, "gradle/wrapper/gradle-wrapper.jar"), "jar");
  fs.writeFileSync(path.join(dir, "gradle/wrapper/gradle-wrapper.properties"), "distributionBase=GRADLE_USER_HOME\ndistributionUrl=https\\://services.gradle.org/distributions/gradle-8.5-bin.zip\n");
  assert.equal(gradleWrapperDist(dir), "gradle-8.5-bin");
  const guh = tmpDir("ad-guh-");
  const env = (extra = {}) => fake.env("2 tests completed, 1 failed\n", 1, { GRADLE_USER_HOME: guh, ...extra });
  assert.equal(gradleDistCached("gradle-8.5-bin", { GRADLE_USER_HOME: guh }), false);
  const { plan, t } = technique(dir, "unit-tests");

  // not cached, no gradle: nothing is started, the step is offered
  let r = await runTechnique(t, { env: env(), resolve: fake.resolve(["java"]) });
  assert.equal(r.status, "not-set-up");
  assert.match(r.reason, /would download gradle-8\.5/);
  assert.match(r.setup, /gradlew.* --version once yourself/);
  assert.deepEqual(fake.calls(), []);
  assert.equal(verdict(plan, [r]), "incomplete");
  // not cached, no gradle, no java
  r = await runTechnique(t, { env: env(), resolve: fake.resolve([]) });
  assert.match(r.reason, /java not found/);
  assert.equal(r.setup, SETUP_HINTS.java);
  // not cached, but gradle is installed: it runs instead
  r = await runTechnique(t, { env: env(), resolve: fake.resolve(["java", "gradle"]) });
  assert.equal(r.status, "fail");
  assert.deepEqual(r.commands, [["gradle", "cleanTest", "test", "--no-daemon", "-Porg.gradle.java.installations.auto-download=false"]]);
  assert.deepEqual(fake.calls(), [["cleanTest", "test", "--no-daemon", "-Porg.gradle.java.installations.auto-download=false"]]);
  // cached: the wrapper's own jar runs, as gradlew itself would start it
  fs.mkdirSync(path.join(guh, "wrapper/dists/gradle-8.5-bin/abc123/gradle-8.5"), { recursive: true });
  assert.equal(gradleDistCached("gradle-8.5-bin", { GRADLE_USER_HOME: guh }), true);
  r = await runTechnique(t, { env: env(), resolve: fake.resolve(["java"]) });
  assert.equal(r.status, "fail");
  assert.deepEqual(r.commands, [["./gradlew", "cleanTest", "test", "--no-daemon", "-Porg.gradle.java.installations.auto-download=false"]]);
  assert.deepEqual(fake.calls(), [["-Dorg.gradle.appname=gradlew", "-classpath", path.join(dir, "gradle/wrapper/gradle-wrapper.jar"), "org.gradle.wrapper.GradleWrapperMain", "cleanTest", "test", "--no-daemon", "-Porg.gradle.java.installations.auto-download=false"]]);
  assert.deepEqual(r.counts && [r.counts.total, r.counts.failed], [2, 1]);
});

// ---------------------------------------------------------------- no downloads, plain names, Windows Maven

test("no toolchain download: Go and rustup are pinned to what is installed, whatever the caller's env says", () => {
  for (const strip of [false, true]) {
    const e = childEnv({ GOTOOLCHAIN: "auto", RUSTUP_AUTO_INSTALL: "1", PATH: "/usr/bin" }, { stripSecrets: strip });
    assert.equal(e.GOTOOLCHAIN, "local");
    assert.equal(e.RUSTUP_AUTO_INSTALL, "0");
  }
  assert.equal(childEnv({}).GOTOOLCHAIN, "local");
  // Gradle's own JDK auto-download is switched off on its command line
  const c = planFor(fixture("gradle-project", { commit: false }), null).techniques[0].commands[0];
  assert.ok(c.args.includes("-Porg.gradle.java.installations.auto-download=false"));
});

test("scoping only uses plain names: a crate, module or project name that could be read as a flag or list runs the whole build", () => {
  const rust = tmpDir("ad-rust-names-");
  fs.writeFileSync(path.join(rust, "Cargo.toml"), '[workspace]\nmembers = ["crates/*"]\n');
  for (const [d, name] of [["good", "good-crate"], ["odd", "--manifest-path=x"]]) {
    fs.mkdirSync(path.join(rust, "crates", d, "src"), { recursive: true });
    fs.writeFileSync(path.join(rust, "crates", d, "Cargo.toml"), `[package]\nname = "${name}"\n`);
    fs.writeFileSync(path.join(rust, "crates", d, "src/lib.rs"), "#[test]\nfn t() {}\n");
  }
  assert.deepEqual(cmdLines(planFor(rust, ["crates/good/src/lib.rs"])).slice(0, 1), ["unit-tests . cargo test -p good-crate"]);
  assert.deepEqual(cmdLines(planFor(rust, ["crates/odd/src/lib.rs"])).slice(0, 1), ["unit-tests . cargo test"]);

  const mvn = tmpDir("ad-mvn-names-");
  fs.writeFileSync(path.join(mvn, "pom.xml"), "<project><artifactId>p</artifactId><modules><module>good</module><module>a,b</module><module>-f</module></modules></project>");
  for (const d of ["good", "a,b", "-f"]) {
    fs.mkdirSync(path.join(mvn, d, "src/test/java"), { recursive: true });
    fs.writeFileSync(path.join(mvn, d, "src/test/java/T.java"), "class T {}\n");
  }
  assert.deepEqual(cmdLines(planFor(mvn, ["good/src/test/java/T.java"])), ["unit-tests . mvn -q test -pl good -am"]);
  assert.deepEqual(cmdLines(planFor(mvn, ["a,b/src/test/java/T.java"])), ["unit-tests . mvn -q test"]);
  assert.deepEqual(cmdLines(planFor(mvn, ["-f/src/test/java/T.java"])), ["unit-tests . mvn -q test"]);

  const gr = tmpDir("ad-gradle-names-");
  fs.writeFileSync(path.join(gr, "settings.gradle"), "include 'good', 'bad name', '--init-script'\n");
  fs.writeFileSync(path.join(gr, "build.gradle"), "\n");
  for (const d of ["good", "bad name", "--init-script"]) {
    fs.mkdirSync(path.join(gr, d, "src/test/java"), { recursive: true });
    fs.writeFileSync(path.join(gr, d, "src/test/java/T.java"), "class T {}\n");
  }
  assert.match(cmdLines(planFor(gr, ["good/src/test/java/T.java"]))[0], /^unit-tests \. gradle :good:cleanTest :good:test --no-daemon/);
  assert.match(cmdLines(planFor(gr, ["bad name/src/test/java/T.java"]))[0], /^unit-tests \. gradle cleanTest test --no-daemon/);
  assert.match(cmdLines(planFor(gr, ["--init-script/src/test/java/T.java"]))[0], /^unit-tests \. gradle cleanTest test --no-daemon/);
});

test("Windows Maven: mvn.cmd is started as java on Maven's classworlds jar, never through cmd.exe", () => {
  const home = "C:\\tools\\apache-maven-3.9.9";
  const locate = () => ({ cmd: null, via: "unreadable-shim", file: `${home}\\bin\\mvn.cmd` });
  const readdir = (d) => {
    assert.equal(d, `${home}\\boot`);
    return ["plexus-classworlds-2.8.0.jar"];
  };
  const java = { cmd: "C:\\jdk\\bin\\java.exe", prefix: [] };
  const r = mavenViaJava("D:\\proj", ["-q", "test"], { platform: "win32", resolve: () => java, locate, readdir });
  assert.equal(r.resolved, java);
  assert.deepEqual(r.args, ["-classpath", `${home}\\boot\\plexus-classworlds-2.8.0.jar`, `-Dclassworlds.conf=${home}\\bin\\m2.conf`, `-Dmaven.home=${home}`, "-Dmaven.multiModuleProjectDirectory=D:\\proj", "org.codehaus.plexus.classworlds.launcher.Launcher", "-q", "test"]);
  assert.deepEqual(r.shown, ["mvn", "-q", "test"]);
  // elsewhere, or without java, or without the jar: nothing (the step to set it up is shown instead)
  assert.equal(mavenViaJava("/p", [], { platform: "linux", resolve: () => java, locate, readdir }), null);
  assert.equal(mavenViaJava("D:\\p", [], { platform: "win32", resolve: () => null, locate, readdir }), null);
  assert.equal(mavenViaJava("D:\\p", [], { platform: "win32", resolve: () => java, locate, readdir: () => [] }), null);
  assert.equal(mavenViaJava("D:\\p", [], { platform: "win32", resolve: () => java, locate: () => ({ cmd: "C:\\m\\mvn.exe", prefix: [], file: "C:\\m\\mvn.exe" }), readdir }), null);
  assert.equal(mavenViaJava("D:\\p", [], { platform: "win32", resolve: () => java, locate: () => ({ cmd: null, via: "missing" }), readdir }), null);
});

// ---------------------------------------------------------------- the real toolchains

// Which toolchains this machine has, by the engine's own probe. The test output names them.
const probed = new Map();
// (Windows: Maven's mvn.cmd counts: the engine starts it as java on its classworlds jar.)
const haveOne = (t) => (probed.has(t) ? probed.get(t) : (probed.set(t, Boolean(resolveTool(t) || (t === "mvn" && mavenViaJava(process.cwd(), [])))), probed.get(t)));
const have = (...tools) => tools.every(haveOne);
const TOOLCHAINS = [
  { lang: "Go", fixture: "go-module", tools: ["go"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "go", break: ["calc.go", "return a + b", "return a - b"] },
  { lang: "Rust", fixture: "rust-crate", tools: ["cargo"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "cargo", break: ["src/lib.rs", "a + b", "a - b"] },
  { lang: "Maven", fixture: "maven-project", tools: ["java", "mvn"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "maven", jvm: true, break: ["src/main/java/example/Calc.java", "return a + b;", "return a - b;"] },
  { lang: "Gradle", fixture: "gradle-project", tools: ["java", "gradle"], expect: { passed: 2, failed: 0, skipped: 1, total: 3 }, runner: "gradle", jvm: true, break: ["src/main/java/example/Calc.java", "return a + b;", "return a - b;"] },
];

for (const tc of TOOLCHAINS) {
  const present = have(...tc.tools);
  test(`real ${tc.lang}: the fixture passes with counts, then a broken change fails`, { skip: present ? false : `${tc.tools.join("+")} not installed here`, timeout: 175_000 }, async (t) => {
    t.diagnostic(`${tc.lang}: toolchain found, ran`);
    // The tools keep their own caches in the real HOME; only the engine's state is temp.
    const env = { ...process.env, AD_ROOT: path.join(tmpDir("ad-real-state-"), ".agent-daemon"), GOTOOLCHAIN: "local" };
    delete env.NODE_TEST_CONTEXT;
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

test("real Go and Rust through the command line: verdict, evidence and the tools line", { skip: have("go") || have("cargo") ? false : "neither go nor cargo is installed here", timeout: 175_000 }, async (t) => {
  for (const [name, tool] of [["go-module", "go"], ["rust-crate", "cargo"]]) {
    if (!have(tool)) continue;
    t.diagnostic(`${tool}: verify run through the CLI`);
    const dir = fixture(name);
    const env = { ...process.env, AD_ROOT: path.join(tmpDir("ad-cli-state-"), ".agent-daemon"), GOTOOLCHAIN: "local" };
    delete env.NODE_TEST_CONTEXT;
    delete env.AD_SESSION_ID;
    const lines = [];
    const code = await verifyMain(["run", "--cwd", dir, "--budget", "full", "--json", "--session", "langs"], { out: (l) => lines.push(l), err: () => {}, env });
    const j = JSON.parse(lines.join("\n"));
    assert.equal(code, 0, lines.join("\n"));
    assert.equal(j.verdict, "pass");
    assert.ok(j.results.some((r) => r.id === "unit-tests" && r.status === "pass" && r.counts.total === 3));
  }
});

// A plain summary of what ran, as a test line, so CI logs show it.
test("which toolchains are installed in this run", (t) => {
  const line = TOOLCHAINS.map((tc) => `${tc.lang}: ${have(...tc.tools) ? "ran" : "skipped (not installed)"}`).join("; ");
  t.diagnostic(line);
  console.log(`verify-langs toolchains: ${line}`);
  assert.ok(line.length > 0);
});
