#!/usr/bin/env node
// Hook latency against a base checkout: the p50 wall time of one `node bin/hook.mjs <event>` call on the base tree and on this
// tree, on the same fixture, alternating runs so drift hits both. packs-2 P0.1a gates the step-table refactor on it: tool.before
// p50 within +10 ms of base.
//
//   node scripts/hook-latency-compare.mjs --base <checkout> [--head <checkout>] [--cases tool.before,tool.before:plugin]
//                                         [--runs 21] [--budget-ms 10] [--json]
//
//   --base    a checkout of the commit to compare against (git worktree add <dir> origin/main; npm ci)
//   --head    this tree by default
//   --cases   event[:plugin] list; the default is the tool.before call as ad's entry runs it and as the plugin's entry runs it
//   exit 1    a case's head p50 is more than --budget-ms over the base p50
//
// Children run with testkit/child-env.mjs's environment (a temp home, no AD_* seams), never the real home.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";
import { writeGuards } from "../src/hooks/guards.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function parseArgs(argv) {
  const o = { base: null, head: path.resolve(HERE, ".."), cases: ["tool.before", "tool.before:plugin"], runs: 21, budgetMs: 10, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--base") o.base = path.resolve(val());
    else if (a === "--head") o.head = path.resolve(val());
    else if (a === "--cases") o.cases = val().split(",").filter(Boolean);
    else if (a === "--runs") o.runs = Number(val());
    else if (a === "--budget-ms") o.budgetMs = Number(val());
    else if (a === "--json") o.json = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!o.base) throw new Error("--base <checkout> is required");
  if (!Number.isInteger(o.runs) || o.runs < 3) throw new Error("--runs must be an integer of at least 3");
  if (!Number.isFinite(o.budgetMs) || o.budgetMs < 0) throw new Error("--budget-ms must be a number of at least 0");
  return o;
}

export const p50 = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The payload each case sends, for a project folder. */
const PAYLOADS = {
  "tool.before": (project) => ({ session_id: "s", cwd: project, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status --short" }, permission_mode: "default" }),
  "tool.after": (project) => ({ session_id: "s", cwd: project, hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: path.join(project, "index.js") } }),
  stop: (project) => ({ session_id: "s", cwd: project, hook_event_name: "Stop" }),
  "prompt.submit": (project) => ({ session_id: "s", cwd: project, hook_event_name: "UserPromptSubmit", prompt: "can you look at why the build output is missing the css files" }),
  "session.start": (project) => ({ session_id: "s", cwd: project, hook_event_name: "SessionStart", source: "startup" }),
};

/** A temp home with a project and twenty rules none of which the call matches (the common case). */
export function makeFixture() {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-latency-cmp-")));
  const root = path.join(home, ".agent-daemon");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, "index.js"), "export {};\n");
  const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: project, windowsHide: true });
  g("init", "-q");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  const rules = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, kind: "command", decision: "ask", reason: `rule ${i}`, rule: { type: "command", program: `tool${i}`, subcommands: ["run"], flags: null } }));
  writeGuards({ projects: { p1: { roots: [project], rules } } }, { root });
  return { home, project, env: outsideRunnerEnv({ home }) };
}

function timeOne(tree, spec, fx) {
  const [event, variant] = spec.split(":");
  const args = [path.join(tree, "bin", "hook.mjs"), event, ...(variant === "plugin" ? ["--host", "claude-code", "--plugin"] : [])];
  const input = JSON.stringify(PAYLOADS[event](fx.project));
  const t = process.hrtime.bigint();
  const r = spawnSync(process.execPath, args, { input, env: fx.env, cwd: fx.project, encoding: "utf8", timeout: 60_000, windowsHide: true });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  if (r.status !== 0) throw new Error(`${spec} in ${tree} exited ${r.status}: ${r.stderr}`);
  return ms;
}

/**
 * Alternate base and head `runs` times per case (the first pair warms the file cache and is dropped) → rows.
 * @returns {{spec: string, base: number, head: number, delta: number, ok: boolean}[]}
 */
export function compare({ base, head, cases, runs, budgetMs }) {
  const fx = makeFixture();
  try {
    for (const spec of cases) if (!PAYLOADS[spec.split(":")[0]]) throw new Error(`no payload for ${spec}`);
    return cases.map((spec) => {
      const b = [];
      const h = [];
      for (let i = 0; i <= runs; i++) {
        // Alternate which goes first, so neither side always runs on the warmer file cache.
        const first = i % 2 === 0;
        const x = timeOne(first ? base : head, spec, fx);
        const y = timeOne(first ? head : base, spec, fx);
        if (i) (first ? b : h).push(x), (first ? h : b).push(y);
      }
      const row = { spec, base: p50(b), head: p50(h) };
      row.delta = row.head - row.base;
      row.ok = row.delta <= budgetMs;
      return row;
    });
  } finally {
    fs.rmSync(fx.home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let o;
  try {
    o = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`hook-latency-compare: ${err.message}`);
    process.exit(2);
  }
  const rows = compare(o);
  if (o.json) console.log(JSON.stringify({ budgetMs: o.budgetMs, runs: o.runs, rows }, null, 1));
  else for (const r of rows) console.log(`${r.ok ? "ok  " : "SLOW"} ${r.spec}: base p50 ${r.base.toFixed(1)} ms, head p50 ${r.head.toFixed(1)} ms, delta ${r.delta >= 0 ? "+" : ""}${r.delta.toFixed(1)} ms (budget +${o.budgetMs} ms, ${o.runs} runs)`);
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}
