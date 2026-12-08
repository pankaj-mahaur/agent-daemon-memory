// Run a plan's techniques as parallel child processes: argv arrays, no shell (the
// same on Windows, where npm/pnpm resolve to their .cmd shims' real scripts), one
// time box per technique and an overall budget. Output is read for counts only
// and never kept.
//
//   runPlan(plan, { env, onProgress })  ->  results[]
//   parseCounts(text, runner)           ->  { passed, failed, skipped, total, runner } | null
//   probeTools(tools)                   ->  { node: "v22…", npm: "10…", python: "3.12…" | null }

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { resolveCommand, systemTool } from "../safe-spawn.mjs";
import { BUDGETS } from "./select.mjs";

const MAX_OUTPUT = 2 * 1024 * 1024;
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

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
    if (tool !== "npm" && !probe(r)) continue;
    return { cmd: r.cmd, prefix: r.prefix ?? [] };
  }
  return null;
}

function defaultProbe(r) {
  try {
    const p = spawnSync(r.cmd, [...(r.prefix ?? []), "--version"], { encoding: "utf8", timeout: 10_000, windowsHide: true, shell: false });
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
      out[t] = null;
      continue;
    }
    try {
      const p = spawnSync(r.cmd, [...r.prefix, "--version"], { encoding: "utf8", timeout: 10_000, windowsHide: true, shell: false });
      out[t] = p.status === 0 ? String(p.stdout || p.stderr).trim().split(/\r?\n/)[0].replace(/^Python\s+/i, "") : null;
    } catch {
      out[t] = null;
    }
  }
  return out;
}

const num = (s) => (s == null ? 0 : Number(s));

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
    // cargo test: one "test result:" line per test binary and doc-test run; they add up.
    cargo: () => {
      const rows = [...text.matchAll(/^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored;/gm)];
      if (!rows.length) return null;
      const sum = (i) => rows.reduce((n, m) => n + Number(m[i]), 0);
      return { passed: sum(1), failed: sum(2), skipped: sum(3), total: sum(1) + sum(2) + sum(3) };
    },
    // go test -v: the top-level "--- PASS/FAIL/SKIP: Name" lines (subtests are indented).
    go: () => {
      const rows = [...text.matchAll(/^--- (PASS|FAIL|SKIP): /gm)];
      if (!rows.length) return null;
      const n = (k) => rows.filter((m) => m[1] === k).length;
      return { passed: n("PASS"), failed: n("FAIL"), skipped: n("SKIP"), total: rows.length };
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
  const all = ["node:test", "jest", "vitest", "mocha", "cargo", "go", "bun", "pytest", "unittest", "tap"];
  const order = runner && tryers[runner] ? [runner, ...all.filter((k) => k !== runner)] : all;
  for (const k of order) {
    const r = tryers[k]();
    if (r) return { ...r, runner: k };
  }
  return null;
}

// Credentials (*_API_KEY, *_TOKEN, *_SECRET, *_PASSWORD) a repo's own scripts get only on the full run.
const AGENT_SECRET_ENV = /(^|_)(API_KEY|TOKEN|SECRET|SECRET_ACCESS_KEY|PASSWORD|AUTH_TOKEN)$/i;

/** The env a check runs with: no colours, no parent test context; on the agent budget, no agent/API tokens. */
export function childEnv(env, { stripSecrets = false } = {}) {
  const e = { ...env, CI: env.CI ?? "1", FORCE_COLOR: "0", NO_COLOR: "1" };
  // A parent node:test run sets this; a child test runner would then report to it, not print counts.
  delete e.NODE_TEST_CONTEXT;
  if (stripSecrets) for (const k of Object.keys(e)) if (AGENT_SECRET_ENV.test(k)) delete e[k];
  return e;
}

function runOne(cmd, args, { cwd, env, timeoutMs, signal, stripSecrets }) {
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
      out += b.toString("utf8");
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

/**
 * Run one technique: its commands in order (stop at the first failure).
 * @returns {Promise<{id, stack, status:"pass"|"fail"|"skip"|"timeout"|"error", reason?, exitCode, durationMs, counts, commands: string[][]}>}
 */
export async function runTechnique(t, { env = process.env, resolve = resolveTool, signal, stripSecrets = false } = {}) {
  const base = { id: t.id, title: t.title, stack: t.stack, kind: t.kind, timeBox: t.timeBox, commands: [], exitCode: null, durationMs: 0, counts: null };
  const deadline = Date.now() + t.timeBox * 1000;
  for (const c of t.commands) {
    if (signal?.aborted) return { ...base, status: "skip", reason: "skipped (budget used up)" };
    const resolved = resolve(c.tool, { env });
    if (!resolved) return { ...base, status: "skip", reason: `${c.tool} not found on PATH` };
    if (c.requires && !fs.existsSync(path.join(t.cwd, c.requires))) return { ...base, status: "skip", reason: `${c.requires.split("/")[1]} not installed (install the project's dependencies first)` };
    if (c.probe) {
      const p = spawnSync(resolved.cmd, [...resolved.prefix, ...c.probe], { cwd: t.cwd, encoding: "utf8", timeout: 15_000, windowsHide: true, shell: false });
      if (p.status !== 0) return { ...base, status: "skip", reason: `${c.probe.filter((a) => !a.startsWith("-"))[0] ?? c.tool} not installed` };
    }
    const [cmd, args] = buildArgv(resolved, c.args);
    base.commands.push([c.tool, ...c.args]);
    const left = deadline - Date.now();
    if (left <= 0) return { ...base, status: "timeout", reason: `time box ${t.timeBox} s used up` };
    const r = await runOne(cmd, args, { cwd: t.cwd, env, timeoutMs: left, signal, stripSecrets });
    base.durationMs += r.durationMs;
    base.exitCode = r.exitCode;
    const counts = c.runner || t.id === "unit-tests" ? parseCounts(r.output, c.runner) : null;
    if (counts) base.counts = counts;
    if (r.error) return { ...base, status: "error", reason: `could not start ${c.tool} (${r.error})` };
    if (r.timedOut) return { ...base, status: "timeout", reason: signal?.aborted ? "stopped at the run's budget" : `time box ${t.timeBox} s` };
    if (r.exitCode !== 0) return { ...base, status: "fail", reason: `exit code ${r.exitCode}` };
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
