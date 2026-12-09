// Run a plan's techniques as parallel child processes: argv arrays, no shell (the
// same on Windows, where npm/pnpm resolve to their .cmd shims' real scripts), one
// time box per technique and an overall budget. Output is read for counts only
// and never kept.
//
//   runPlan(plan, { env, onProgress })  ->  results[]
//   parseCounts(text, runner)           ->  { passed, failed, skipped, total, runner } | null
//   probeTools(tools)                   ->  { node: "v22…", npm: "10…", python: "3.12…", go: "1.22…" … | null }
//
// Go, Rust (cargo) and Java/Kotlin (mvn, gradle) run like the rest: argv, no shell, one time
// box. A toolchain that is not installed is "not-set-up", with the step for the user's OK;
// nothing here downloads a toolchain (a Gradle wrapper whose distribution is not already
// cached is not run: its first run would download Gradle).

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { resolveCommand, systemTool } from "../safe-spawn.mjs";
import { BUDGETS } from "./select.mjs";
import { classifyCause } from "./causes.mjs";

const MAX_OUTPUT = 2 * 1024 * 1024;
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

// How each tool says its version: `go` has no --version flag, `java` prints to stderr.
const PROBE_ARGS = { go: ["version"], java: ["-version"] };
export const probeArgs = (tool) => PROBE_ARGS[tool] ?? ["--version"];

// Toolchains verify may find missing; the step that would set each up (never run for the user).
export const SETUP_HINTS = Object.freeze({
  go: "install Go (https://go.dev/dl/)",
  cargo: "install Rust with rustup (https://rustup.rs)",
  java: "install a JDK (https://adoptium.net)",
  mvn: "install Apache Maven (https://maven.apache.org/install.html)",
  gradle: "run `gradle wrapper` in the project (needs Gradle installed) or install Gradle (https://gradle.org/install/)",
});

/** Candidate program names for a tool, in order. */
export function toolCandidates(tool, platform = process.platform) {
  if (tool === "python") return platform === "win32" ? ["python", "py", "python3"] : ["python3", "python"];
  return [tool];
}

/**
 * How to start a tool without a shell: { cmd, prefix } or null when it isn't installed.
 * node is always this Node. Windows names resolve to absolute paths (npm.cmd -> node + npm-cli.js).
 */
export function resolveTool(tool, { env = process.env, platform = process.platform, execPath = process.execPath, probe = defaultProbe } = {}) {
  if (tool === "node") return { cmd: execPath, prefix: [] };
  if (tool === "npm") {
    // The npm that ships with this Node, run by this Node: no shim to parse on Windows.
    const dir = path.dirname(execPath);
    for (const f of [path.join(dir, "node_modules", "npm", "bin", "npm-cli.js"), path.join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")]) {
      if (fs.existsSync(f)) return { cmd: execPath, prefix: [f] };
    }
  }
  for (const name of toolCandidates(tool, platform)) {
    const r = resolveCommand(name, { env, platform });
    if (!r.cmd) continue;
    if (tool !== "npm" && !probe(r, tool)) continue;
    return { cmd: r.cmd, prefix: r.prefix ?? [] };
  }
  return null;
}

function defaultProbe(r, tool) {
  try {
    const p = spawnSync(r.cmd, [...(r.prefix ?? []), ...probeArgs(tool)], { encoding: "utf8", timeout: 10_000, windowsHide: true, shell: false });
    return p.status === 0;
  } catch {
    return false;
  }
}

/** The argv a command runs as: [file, args]. Throws for a shell-only form. */
export function buildArgv(resolved, args) {
  if (!resolved?.cmd) throw new Error("tool not resolved");
  for (const a of args) if (typeof a !== "string") throw new Error("argv entries are strings");
  return [resolved.cmd, [...resolved.prefix, ...args]];
}

/** Version strings of the tools, or null when missing. */
export function probeTools(tools = ["node", "npm", "python"], opts = {}) {
  const out = {};
  for (const t of tools) {
    if (t === "node") {
      out.node = process.version;
      continue;
    }
    const r = resolveTool(t, opts);
    if (!r) {
      // Windows: mvn.cmd is run through java (mavenViaJava), so it counts as installed.
      out[t] = t === "mvn" && mavenViaJava(process.cwd(), [], opts) ? "installed (started through java)" : null;
      continue;
    }
    try {
      const p = spawnSync(r.cmd, [...r.prefix, ...probeArgs(t)], { encoding: "utf8", timeout: 15_000, windowsHide: true, shell: false });
      const first = String(p.stdout || p.stderr).split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
      out[t] = p.status === 0 ? first.replace(/^Python\s+/i, "").replace(/^go version\s+/i, "") : null;
    } catch {
      out[t] = null;
    }
  }
  return out;
}

const num = (s) => (s == null ? 0 : Number(s));

/**
 * Counts from `go test -json`, fed in pieces (a big suite's stream is longer than the kept
 * output): the last pass/fail/skip event of each test counts. Lines that aren't JSON
 * (a build error, a stray print) are ignored.
 */
export function createGoCounter() {
  const last = new Map();
  let tail = "";
  let events = 0;
  const line = (l) => {
    if (l.charCodeAt(0) !== 123) return;
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      return;
    }
    if (!e || typeof e.Action !== "string") return;
    events++;
    if (e.Test && ["pass", "fail", "skip"].includes(e.Action)) last.set(`${e.Package ?? ""}\0${e.Test}`, e.Action);
  };
  return {
    push(chunk) {
      tail += chunk;
      const parts = tail.split("\n");
      tail = parts.pop();
      if (tail.length > 1_000_000) tail = "";
      for (const l of parts) line(l.trimEnd());
    },
    result() {
      if (tail) {
        line(tail.trimEnd());
        tail = "";
      }
      if (!events) return null;
      let passed = 0;
      let failed = 0;
      let skipped = 0;
      for (const a of last.values()) a === "pass" ? passed++ : a === "fail" ? failed++ : skipped++;
      return { passed, failed, skipped, total: passed + failed + skipped };
    },
  };
}

/**
 * Counts from the XML reports a JVM test task wrote after `sinceMs`: Maven's surefire
 * (target/surefire-reports) or Gradle (build/test-results/test), in the project or its
 * modules. `mvn -q` prints nothing for a passing run, so the reports are the counts.
 */
export function readJvmReports(cwd, kind, sinceMs) {
  const tail = kind === "maven" ? ["target", "surefire-reports"] : ["build", "test-results", "test"];
  const dirs = [];
  let seen = 0;
  const walk = (d, depth) => {
    if (depth > 6 || seen++ > 4000) return;
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (!e.isDirectory() || e.name === "node_modules" || e.name === ".git") continue;
      const p = path.join(d, e.name);
      if (e.name === tail[0] && tail.length > 1) {
        const rep = path.join(p, ...tail.slice(1));
        if (fs.existsSync(rep)) dirs.push(rep);
      }
      if (e.name !== tail[0]) walk(p, depth + 1);
    }
  };
  walk(cwd, 0);
  let found = false;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const dir of dirs) {
    let names = [];
    try {
      names = fs.readdirSync(dir).filter((n) => /^TEST-.*\.xml$/.test(n));
    } catch {
      continue;
    }
    for (const n of names) {
      const f = path.join(dir, n);
      let head;
      try {
        if (fs.statSync(f).mtimeMs < sinceMs) continue;
        const fd = fs.openSync(f, "r");
        try {
          const buf = Buffer.alloc(4096);
          head = buf.subarray(0, fs.readSync(fd, buf, 0, 4096, 0)).toString("utf8");
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        continue;
      }
      const tag = head.match(/<testsuite\b[^>]*>/)?.[0];
      if (!tag) continue;
      const attr = (k) => {
        const m = tag.match(new RegExp(`\\b${k}="(\\d+)"`));
        return m ? Number(m[1]) : 0;
      };
      const total = attr("tests");
      const fail = attr("failures") + attr("errors");
      const skip = attr("skipped");
      found = true;
      failed += fail;
      skipped += skip;
      passed += Math.max(0, total - fail - skip);
    }
  }
  return found ? { passed, failed, skipped, total: passed + failed + skipped, runner: kind } : null;
}

/** Pass/fail/skip counts from a test runner's output (node:test, jest, vitest, mocha, pytest, unittest, plain TAP, cargo test, go test -v, bun test). */
export function parseCounts(raw, runner = null) {
  const text = String(raw ?? "").replace(ANSI, "");
  const tryers = {
    "node:test": () => {
      const get = (k) => {
        const m = [...text.matchAll(new RegExp(`^\\s*(?:#|ℹ)\\s*${k}\\s+(\\d+)\\s*$`, "gm"))];
        return m.length ? Number(m[m.length - 1][1]) : null;
      };
      const pass = get("pass");
      const fail = get("fail");
      if (pass == null && fail == null) return null;
      const skipped = num(get("skipped")) + num(get("todo"));
      const total = get("tests") ?? num(pass) + num(fail) + skipped;
      return { passed: num(pass), failed: num(fail), skipped, total };
    },
    jest: () => {
      const m = text.match(/^Tests:\s+(.+?)\s*$/m);
      if (!m) return null;
      const part = (k) => num(m[1].match(new RegExp(`(\\d+) ${k}`))?.[1]);
      return { passed: part("passed"), failed: part("failed"), skipped: part("skipped") + part("todo"), total: part("total") };
    },
    vitest: () => {
      const m = text.match(/^\s*Tests\s+(.+?)\((\d+)\)\s*$/m);
      if (!m) return null;
      const part = (k) => num(m[1].match(new RegExp(`(\\d+) ${k}`))?.[1]);
      return { passed: part("passed"), failed: part("failed"), skipped: part("skipped") + part("todo"), total: Number(m[2]) };
    },
    mocha: () => {
      const pass = text.match(/^\s*(\d+) passing\b/m);
      if (!pass) return null;
      const failed = num(text.match(/^\s*(\d+) failing\b/m)?.[1]);
      const skipped = num(text.match(/^\s*(\d+) pending\b/m)?.[1]);
      return { passed: Number(pass[1]), failed, skipped, total: Number(pass[1]) + failed + skipped };
    },
    pytest: () => {
      const lines = text.split(/\r?\n/).filter((l) => /\d+ (passed|failed|error|errors|skipped)\b/.test(l) && /\bin [\d.]+s\b/.test(l));
      const l = lines[lines.length - 1];
      if (!l) return /\bno tests ran\b/.test(text) ? { passed: 0, failed: 0, skipped: 0, total: 0 } : null;
      const part = (re) => num(l.match(re)?.[1]);
      const passed = part(/(\d+) passed/);
      const failed = part(/(\d+) failed/) + part(/(\d+) errors?\b/);
      const skipped = part(/(\d+) skipped/) + part(/(\d+) xfailed/) + part(/(\d+) deselected/);
      return { passed, failed, skipped, total: passed + failed + skipped + part(/(\d+) xpassed/) };
    },
    go: () => {
      const c = createGoCounter();
      c.push(`${text}\n`);
      const json = c.result();
      if (json) return json;
      // go test -v (not -json): the top-level "--- PASS/FAIL/SKIP: Name" lines (subtests are indented).
      const rows = [...text.matchAll(/^--- (PASS|FAIL|SKIP): /gm)];
      if (!rows.length) return null;
      const n = (k) => rows.filter((m) => m[1] === k).length;
      return { passed: n("PASS"), failed: n("FAIL"), skipped: n("SKIP"), total: rows.length };
    },
    // One "test result:" line per test binary (unit tests, each tests/ file, doc tests).
    cargo: () => {
      let found = false;
      let passed = 0;
      let failed = 0;
      let skipped = 0;
      for (const m of text.matchAll(/^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored;/gm)) {
        found = true;
        passed += Number(m[1]);
        failed += Number(m[2]);
        skipped += Number(m[3]);
      }
      return found ? { passed, failed, skipped, total: passed + failed + skipped } : null;
    },
    // Surefire's totals (one block per module), when the log has them; a passing `mvn -q` has none (readJvmReports).
    maven: () => {
      let found = false;
      let total = 0;
      let failed = 0;
      let skipped = 0;
      for (const m of text.matchAll(/Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)(?![^\n]* - in )/g)) {
        found = true;
        total += Number(m[1]);
        failed += Number(m[2]) + Number(m[3]);
        skipped += Number(m[4]);
      }
      return found ? { passed: Math.max(0, total - failed - skipped), failed, skipped, total } : null;
    },
    // Gradle prints counts only when tests fail: "5 tests completed, 1 failed, 1 skipped".
    gradle: () => {
      const m = text.match(/(\d+) tests? completed(?:, (\d+) failed)?(?:, (\d+) skipped)?/);
      if (!m) return null;
      const total = Number(m[1]);
      const failed = num(m[2]);
      const skipped = num(m[3]);
      return { passed: Math.max(0, total - failed - skipped), failed, skipped, total };
    },
    unittest: () => {
      const ran = text.match(/^Ran (\d+) tests? in/m);
      if (!ran) return null;
      const total = Number(ran[1]);
      const fail = text.match(/^FAILED \(([^)]*)\)/m);
      const f = fail ? num(fail[1].match(/failures=(\d+)/)?.[1]) + num(fail[1].match(/errors=(\d+)/)?.[1]) : 0;
      const sk = num(text.match(/skipped=(\d+)/)?.[1]) + num(text.match(/expected failures=(\d+)/)?.[1]);
      return { passed: total - f - sk, failed: f, skipped: sk, total };
    },
    // Plain TAP (tape, tap, node:test's tap reporter without a summary): the top-level
    // "ok" / "not ok" lines, "# SKIP" and "# TODO" directives. Nested (indented) subtests are not counted.
    tap: () => {
      const lines = text.split(/\r?\n/).filter((l) => /^(?:not )?ok \d+\b/.test(l));
      if (!lines.length) return null;
      let passed = 0, failed = 0, skipped = 0;
      for (const l of lines) {
        if (/#\s*(skip|todo)\b/i.test(l)) skipped++;
        else if (l.startsWith("not ok")) failed++;
        else passed++;
      }
      return { passed, failed, skipped, total: passed + failed + skipped };
    },
    // bun test: " 3 pass", " 1 fail", " 2 skip" lines and "Ran N tests across".
    bun: () => {
      if (!/^Ran \d+ tests? across\b/m.test(text)) return null;
      const n = (k) => num(text.match(new RegExp(`^\\s*(\\d+) ${k}\\s*$`, "m"))?.[1]);
      const passed = n("pass"), failed = n("fail"), skipped = n("skip") + n("todo");
      return { passed, failed, skipped, total: passed + failed + skipped };
    },
  };
  // The anchored formats first; pytest's and unittest's looser lines (and plain TAP) last.
  const early = ["node:test", "jest", "vitest", "mocha", "cargo", "go", "bun", "pytest", "unittest"];
  const all = [...early, ...Object.keys(tryers).filter((k) => !early.includes(k) && k !== "tap"), "tap"];
  const order = runner && tryers[runner] ? [runner, ...all.filter((k) => k !== runner)] : all;
  for (const k of order) {
    const r = tryers[k]();
    if (r) return { ...r, runner: k };
  }
  return null;
}

// Credentials (*_API_KEY, *_TOKEN, *_SECRET, *_PASSWORD, *_PASS, *_PWD, *_COOKIE, *_CREDENTIAL(S), *_PRIVATE_KEY,
// *_SECRET_ACCESS_KEY, *_DATABASE_URL) a repo's own scripts get only on the full run. A bare PWD is the working directory.
const AGENT_SECRET_ENV = /(^|_)(API_?KEY|TOKEN|AUTH_?TOKEN|SECRET|SECRET_ACCESS_KEY|PASSWORD|PASSWD|PASS|PWD|COOKIES?|CREDENTIALS?|PRIVATE(_?KEY)?|DATABASE_URL|DB_URL)$/i;
// The product's own variables and the agent hosts': a repo's script never sees AD_ROOT (the state's root),
// AD_TOOL_SHELL, a session id, or the host's tokens, on any budget.
const HOST_ENV = /^(AD_|CLAUDE_|CLAUDECODE|CODEX_)/i;
const bareSecretName = (k) => /^(PWD|OLDPWD)$/i.test(k);

/** The env a check runs with: no colours, no parent test context, none of the product's or the agent hosts' variables; on the agent budget, no credentials. */
export function childEnv(env, { stripSecrets = false } = {}) {
  const e = { ...env, CI: env.CI ?? "1", FORCE_COLOR: "0", NO_COLOR: "1" };
  // A parent node:test run sets this; a child test runner would then report to it, not print counts.
  delete e.NODE_TEST_CONTEXT;
  // No toolchain downloads: Go would fetch the toolchain a go.mod names, rustup the one a rust-toolchain file names.
  e.GOTOOLCHAIN = "local";
  e.RUSTUP_AUTO_INSTALL = "0";
  for (const k of Object.keys(e)) if (HOST_ENV.test(k)) delete e[k];
  if (stripSecrets) for (const k of Object.keys(e)) if (AGENT_SECRET_ENV.test(k) && !bareSecretName(k)) delete e[k];
  return e;
}

function runOne(cmd, args, { cwd, env, timeoutMs, signal, stripSecrets, onChunk }) {
  return new Promise((resolve) => {
    const started = Date.now();
    if (signal?.aborted) {
      resolve({ exitCode: null, timedOut: true, durationMs: 0, output: "" });
      return;
    }
    let out = "";
    let done = false;
    let timedOut = false;
    let child;
    try {
      // POSIX: its own process group, so a time box kills the whole tree (npm -> sh -> node -> …).
      child = spawn(cmd, args, { cwd, env: childEnv(env, { stripSecrets }), shell: false, windowsHide: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ exitCode: null, error: e.code ?? e.message, durationMs: 0, output: "" });
      return;
    }
    // Keep the tail: runners print their counts last.
    const take = (b) => {
      const text = b.toString("utf8");
      if (onChunk) onChunk(text);
      out += text;
      if (out.length > MAX_OUTPUT * 2) out = out.slice(-MAX_OUTPUT);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const kill = () => {
      timedOut = true;
      killTree(child);
    };
    const timer = setTimeout(kill, timeoutMs);
    const onAbort = () => kill();
    signal?.addEventListener("abort", onAbort, { once: true });
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve({ ...r, timedOut, durationMs: Date.now() - started, output: out.slice(-MAX_OUTPUT) });
    };
    child.on("error", (e) => finish({ exitCode: null, error: e.code ?? e.message }));
    child.on("close", (code, sig) => finish({ exitCode: code, signal: sig }));
    // A grandchild holding the pipes open must not hold the run: after exit, drain briefly, then finish.
    child.on("exit", (code, sig) => {
      if (timedOut) killTree(child);
      setTimeout(() => finish({ exitCode: code, signal: sig }), 500).unref();
    });
  });
}

/** POSIX: every live descendant of pid, found by parent pid (Linux /proc; elsewhere pgrep -P). */
export function descendants(pid) {
  const kids = (p) => {
    if (process.platform === "linux") {
      const out = [];
      let names = [];
      try {
        names = fs.readdirSync("/proc").filter((n) => /^\d+$/.test(n));
      } catch {
        return out;
      }
      for (const n of names) {
        try {
          const stat = fs.readFileSync(`/proc/${n}/stat`, "utf8");
          // pid (comm) state ppid …; comm may hold spaces or parens: read after the last ")".
          if (Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]) === p) out.push(Number(n));
        } catch {}
      }
      return out;
    }
    try {
      const r = spawnSync("pgrep", ["-P", String(p)], { encoding: "utf8", timeout: 3000, shell: false });
      return String(r.stdout || "").split(/\s+/).filter(Boolean).map(Number);
    } catch {
      return [];
    }
  };
  const all = [];
  const queue = [pid];
  while (queue.length && all.length < 1000) {
    for (const k of kids(queue.shift())) if (!all.includes(k)) {
      all.push(k);
      queue.push(k);
    }
  }
  return all;
}

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    try {
      const taskkill = systemTool("taskkill");
      if (taskkill) spawnSync(taskkill, ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, shell: false, timeout: 5000 });
    } catch {}
  } else {
    // Descendants first (a grandchild that called setsid left our process group), then the group.
    const tree = descendants(child.pid);
    for (const p of tree) {
      try {
        process.kill(p, "SIGKILL");
      } catch {}
    }
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  }
  try {
    child.kill("SIGKILL");
  } catch {}
}

const GRADLE_URL = /^\s*distributionUrl\s*=\s*(.+?)\s*$/m;

/** The folder name Gradle caches a wrapper distribution under ("gradle-8.5-bin"), or null. */
export function gradleWrapperDist(cwd) {
  try {
    const props = fs.readFileSync(path.join(cwd, "gradle", "wrapper", "gradle-wrapper.properties"), "utf8");
    return props.match(GRADLE_URL)?.[1]?.replace(/\\:/g, ":").match(/\/(gradle-[^/]+?)\.zip$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Is that wrapper distribution already unpacked in Gradle's cache? (No download happens to find out.) */
export function gradleDistCached(dist, env = process.env) {
  const home = env.GRADLE_USER_HOME || path.join(env.HOME || env.USERPROFILE || "", ".gradle");
  const base = path.join(home, "wrapper", "dists", dist);
  try {
    return fs.readdirSync(base).some((h) => fs.existsSync(path.join(base, h, dist.replace(/-(bin|all)$/, ""))));
  } catch {
    return false;
  }
}

/**
 * Windows: Maven is installed as mvn.cmd, a batch file this engine never starts (no shell, no cmd.exe).
 * What the batch file does is start `java` on Maven's classworlds jar, so that is started directly:
 * { resolved: java, args: [...fixed, ...] } or null. Not used where mvn starts as itself (POSIX, mvn.exe).
 * (.mvn/jvm.config is a batch-file feature and is not read.)
 */
export function mavenViaJava(cwd, args, { env = process.env, platform = process.platform, resolve = resolveTool, locate = resolveCommand, readdir = (d) => fs.readdirSync(d) } = {}) {
  if (platform !== "win32") return null;
  const java = resolve("java", { env });
  const found = locate("mvn", { env, platform });
  if (!java || found?.cmd || !/\.(cmd|bat)$/i.test(found?.file ?? "")) return null;
  const home = path.win32.dirname(path.win32.dirname(found.file));
  let jar;
  try {
    jar = readdir(path.win32.join(home, "boot")).find((n) => /^plexus-classworlds-.*\.jar$/.test(n));
  } catch {
    return null;
  }
  if (!jar) return null;
  const launch = ["-classpath", path.win32.join(home, "boot", jar), `-Dclassworlds.conf=${path.win32.join(home, "bin", "m2.conf")}`, `-Dmaven.home=${home}`, `-Dmaven.multiModuleProjectDirectory=${cwd}`, "org.codehaus.plexus.classworlds.launcher.Launcher"];
  return { resolved: java, args: [...launch, ...args], shown: ["mvn", ...args] };
}

/**
 * How one command starts: { resolved, args, shown } | { notSetUp: { reason, setup } } | { missing: tool }.
 * A Gradle wrapper runs as `java -classpath gradle-wrapper.jar …` (what gradlew itself does, with no
 * script or batch file to start) and only when its distribution is cached; otherwise an installed
 * gradle; otherwise not-set-up. Nothing is downloaded here.
 */
function prepare(c, t, env, resolve, via = {}) {
  if (c.wrapper === "gradle") {
    const jar = path.join(t.cwd, "gradle", "wrapper", "gradle-wrapper.jar");
    const dist = gradleWrapperDist(t.cwd);
    const java = resolve("java", { env });
    if (java && fs.existsSync(jar) && dist && gradleDistCached(dist, env)) {
      return { resolved: java, args: ["-Dorg.gradle.appname=gradlew", "-classpath", jar, "org.gradle.wrapper.GradleWrapperMain", ...c.args], shown: [c.tool, ...c.args] };
    }
    const installed = resolve("gradle", { env });
    if (installed) return { resolved: installed, args: c.args, shown: ["gradle", ...c.args] };
    if (!java) return { notSetUp: { reason: "java not found on PATH", setup: SETUP_HINTS.java } };
    return { notSetUp: { reason: `the Gradle wrapper would download ${dist ? dist.replace(/-(bin|all)$/, "") : "Gradle"} on its first run`, setup: `run ${process.platform === "win32" ? "gradlew.bat" : "./gradlew"} --version once yourself (it downloads Gradle from services.gradle.org), or install Gradle` } };
  }
  const resolved = resolve(c.tool, { env });
  if (resolved) return { resolved, args: c.args, shown: [c.tool, ...c.args] };
  if (c.tool === "mvn") {
    const j = mavenViaJava(t.cwd, c.args, { env, resolve, ...via });
    if (j) return j;
  }
  return SETUP_HINTS[c.tool] ? { notSetUp: { reason: `${c.tool} not found on PATH`, setup: SETUP_HINTS[c.tool] } } : { missing: c.tool };
}

/**
 * Run one technique: its commands in order (stop at the first failure).
 * @returns {Promise<{id, stack, status:"pass"|"fail"|"skip"|"timeout"|"error"|"not-set-up", reason?, setup?, cause?, exitCode, durationMs, counts, commands: string[][]}>}
 */
export async function runTechnique(t, { env = process.env, resolve = resolveTool, signal, stripSecrets = false, via } = {}) {
  const base = { id: t.id, title: t.title, stack: t.stack, kind: t.kind, timeBox: t.timeBox, commands: [], exitCode: null, durationMs: 0, counts: null };
  const deadline = Date.now() + t.timeBox * 1000;
  for (const c of t.commands) {
    if (signal?.aborted) return { ...base, status: "skip", reason: "skipped (budget used up)" };
    const prep = prepare(c, t, env, resolve, via);
    if (prep.notSetUp) return { ...base, status: "not-set-up", reason: prep.notSetUp.reason, setup: prep.notSetUp.setup };
    if (prep.missing) return { ...base, status: "skip", reason: `${c.tool} not found on PATH` };
    const { resolved } = prep;
    if (c.requires && !fs.existsSync(path.join(t.cwd, c.requires))) return { ...base, status: "skip", reason: `${c.requires.split("/")[1]} not installed (install the project's dependencies first)` };
    if (c.probe) {
      const p = spawnSync(resolved.cmd, [...resolved.prefix, ...c.probe], { cwd: t.cwd, env: childEnv(env), encoding: "utf8", timeout: 15_000, windowsHide: true, shell: false });
      if (p.status !== 0) return { ...base, status: "skip", reason: `${c.probe.filter((a) => !a.startsWith("-"))[0] ?? c.tool} not installed` };
    }
    const [cmd, args] = buildArgv(resolved, prep.args);
    base.commands.push(prep.shown);
    const left = deadline - Date.now();
    if (left <= 0) return { ...base, status: "timeout", cause: "timeout", reason: `time box ${t.timeBox} s used up` };
    const goCount = c.runner === "go" ? createGoCounter() : null;
    const startedAt = Date.now();
    const r = await runOne(cmd, args, { cwd: t.cwd, env, timeoutMs: left, signal, stripSecrets, onChunk: goCount ? (s) => goCount.push(s) : undefined });
    base.durationMs += r.durationMs;
    base.exitCode = r.exitCode;
    let counts = null;
    if (c.reports) counts = readJvmReports(t.cwd, c.reports, startedAt - 2000);
    if (!counts && goCount) counts = goCount.result();
    if (!counts && (c.runner || t.id === "unit-tests")) counts = parseCounts(r.output, c.runner);
    if (counts) base.counts = { ...counts, runner: counts.runner ?? c.runner };
    if (r.error) return { ...base, status: "error", reason: `could not start ${c.tool} (${r.error})` };
    if (r.timedOut) return { ...base, status: "timeout", cause: "timeout", reason: signal?.aborted ? "stopped at the run's budget" : `time box ${t.timeBox} s` };
    if (r.exitCode !== 0) {
      const cause = classifyCause(r.output);
      return { ...base, status: "fail", ...(cause ? { cause } : {}), reason: `exit code ${r.exitCode}` };
    }
  }
  if (t.id === "unit-tests" && base.counts && base.counts.total === 0) return { ...base, status: "fail", reason: "the runner found no tests — never a pass" };
  return { ...base, status: "pass" };
}

/**
 * Run the plan's techniques in parallel (at most `concurrency` at once) inside the budget.
 * @param {{techniques: any[], budget: "agent"|"full"}} plan
 */
export async function runPlan(plan, { env = process.env, concurrency = 4, onProgress = () => {}, resolve, budgetSeconds = BUDGETS[plan.budget].seconds } = {}) {
  const ac = new AbortController();
  const overall = setTimeout(() => ac.abort(), budgetSeconds * 1000);
  const list = plan.techniques;
  const results = new Array(list.length);
  let next = 0;
  let started = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      started++;
      onProgress(`running ${list[i].id}${list[i].stack !== "." ? ` (${list[i].stack})` : ""} (${started}/${list.length})`);
      results[i] = ac.signal.aborted
        ? { id: list[i].id, title: list[i].title, stack: list[i].stack, status: "skip", reason: "skipped (budget used up)", commands: [], exitCode: null, durationMs: 0, counts: null }
        : await runTechnique(list[i], { env, signal: ac.signal, stripSecrets: plan.budget === "agent", ...(resolve ? { resolve } : {}) });
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  } finally {
    clearTimeout(overall);
  }
  return results;
}
