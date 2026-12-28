// Shared fixtures for the M4 verify x flows tests (test/flows-verify*.test.mjs): a project repo with a linked
// worktree and a flows run record, the rendered workflows run on a fake host, a faithful tester that really calls the
// verify engine, and the read-only gate step answered by the real verify_status.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { verifyMain } from "../src/verify/cli.mjs";
import { screenBash } from "../src/flows/bash-screen.mjs";
import * as gate from "../src/verify/flows-gate.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { git, tempHomeEnv, tmpDir } from "../testkit/verify-fixtures.mjs";

export const SRC = loadSources();
export const TREE = renderClaude(SRC);
export const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/**
 * What a tester does with verify_run, as its brief says: when the tool answers not-run and prints a `verify run --cwd` command, that
 * command goes through the run guard's screen and then runs (the engine's CLI in this process, for npx). → the text it reports from.
 */
export async function shellVerify(args, { projectDir, env }) {
  const said = await verifyRunTool(args, { projectDir, env });
  const printed = /: (npx -y \S+ verify run(?: --cwd "[^"]+")?)$/m.exec(said);
  if (!/^verdict: not-run \(not a pass\)$/m.test(said) || !printed) return said; // refused, or a work mode that runs nothing
  const dir = /^folder: (.*?)(?: \(linked worktree\))?$/m.exec(said)[1];
  const ctx = { writeRoots: [dir], readRoots: [], meta: null, tmp: null, protect: [], home: env.HOME, platform: process.platform, runId: RUN_ID, real: (p) => p, toolchain: [], agentType: "flow:tester" };
  const why = screenBash(`cd "${dir}" && ${printed[1]}`, ctx);
  if (why) throw new Error(`the run guard refuses the printed command: ${why}`);
  const lines = [];
  await verifyMain(["run", "--cwd", dir, ...(args.session ? ["--session", args.session] : [])], { out: (l) => lines.push(l), err: () => {}, env });
  return lines.join("\n");
}

/* ---------------------------------------------------------------- the workflows, with the real engine behind the fake tester */

export const RUN_ID = "r00001";
export const sh = (dir, args, env = {}) =>
  execFileSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=t", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } }).trim();

/** A project repo (plain `node test.js`) with a linked worktree holding the run's change, and the flows run record the main thread would have written. */
export function runRepo(testBody, { withTrustChange = false, files = {} } = {}) {
  const { env } = tempHomeEnv();
  delete env.AD_VERIFY_MODE;
  delete env.CLAUDE_PROJECT_DIR;
  const project = path.join(tmpDir("ad-flows-vx-"), "proj");
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, "package.json"), JSON.stringify({ name: "p", private: true, scripts: { test: "node test.js" } }));
  fs.writeFileSync(path.join(project, "test.js"), testBody);
  fs.writeFileSync(path.join(project, "index.js"), "module.exports = 1;\n");
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(project, f), body);
  git(project, ["init", "-q"]);
  git(project, ["add", "-A"]);
  git(project, ["commit", "-q", "-m", "base"]);
  const base = git(project, ["rev-parse", "HEAD"]).trim();
  const root = path.join(tmpDir("ad-flows-vxwt-"), "flows-r00001");
  git(project, ["worktree", "add", "-q", "-b", "flows-r00001", root, "HEAD"]);
  const wt = fs.realpathSync.native(root);
  fs.appendFileSync(path.join(wt, "index.js"), "// the run's change\n");
  if (withTrustChange) fs.appendFileSync(path.join(wt, "test.js"), "// a test line the run touched\n");
  const r = { env, project: fs.realpathSync.native(project), wt, base, meta: tmpDir("ad-flows-vxmeta-") };
  setRunState(r, "running");
  return r;
}
/** The main thread's run record (`flows state`): the marker the flows gate reads. */
export function setRunState(r, state, extra = {}) {
  const dir = path.join(adRoot({ env: r.env }), "flows", "runs", "repo0000000001", RUN_ID);
  fs.mkdirSync(dir, { recursive: true });
  const common = fs.realpathSync.native(path.join(r.project, ".git"));
  fs.writeFileSync(path.join(dir, "run.json"), JSON.stringify({ v: 1, runId: RUN_ID, repo: "repo0000000001", session: "s1", preset: "build", workspace: "workspace", state, T: r.project, common, W: r.wt, meta: r.meta, runDir: dir, nonce: "0".repeat(24), ...extra }));
}
/** What a tester's snapshot lines do: a tree of the workspace on a throwaway index, a commit on the base, refs/flows/<run>/<name>. */
export function snapshot(r, name) {
  const idx = path.join(r.meta, `${name}.index`);
  const e = { GIT_INDEX_FILE: idx };
  sh(r.wt, ["read-tree", "HEAD"], e);
  sh(r.wt, ["add", "-A", "--", ":/", ":(exclude,literal).flows-meta"], e);
  const tree = sh(r.wt, ["write-tree"], e);
  const sha = sh(r.wt, ["commit-tree", "-p", r.base, "-m", name, tree]);
  sh(r.wt, ["update-ref", "--create-reflog", `refs/flows/${RUN_ID}/${name}`, sha, ""]);
  return sha;
}
export const TAP = "console.log('TAP version 13');console.log('ok 1 - a');console.log('ok 2 - b');console.log('1..2');\n";
export const TAP_FAIL = "console.log('TAP version 13');console.log('not ok 1 - a');console.log('1..1');process.exit(1);\n";
export const PLAIN = "require('./index.js'); console.log('all good');\n";

export const baseArgs = (r, extra = {}) => ({ runId: RUN_ID, pointerCheck: '"/plugin/scripts/flows-pointer-check"', root: r.wt, meta: r.meta, base: r.base, session: "sonnet", profile: "default", checks: ["npm test"], ...extra });
export const ARGS = {
  "build-run": (r) => baseArgs(r, { plan: "the plan" }),
  "iterate-run": (r) => baseArgs(r, { task: "make it pass" }),
  "fix-run": (r) => baseArgs(r, { task: "the bug" }),
  "parallel-run": (r) => baseArgs(r, { plan: "the plan", parts: [1, 2, 3].map((i) => ({ id: `p${i}`, root: `${r.wt}-p${i}`, wave: 1, files: [`f${i}`] })) }),
};
export const PRESETS = Object.keys(ARGS);

/** Run a rendered workflow script on a fake host: `tester(prompt, call)` answers the tester, `other` the rest. */
export async function runFlow(name, args, { tester, other }) {
  const body = TREE[`workflows/${name}.js`].replace(/^export const meta = .*\n/, "");
  const calls = [];
  const agent = async (prompt, opts) => {
    calls.push({ prompt, opts });
    if (opts.agentType === "flow:tester") return tester(prompt, opts);
    return other(prompt, opts);
  };
  const parallel = async (fns) => Promise.all(fns.map((f) => f()));
  let result;
  let error;
  try {
    result = await new AsyncFunction("args", "agent", "parallel", body)(args, agent, parallel);
  } catch (e) {
    error = e;
  }
  return { calls, result, error };
}
// Reviewers find nothing blocking; the fix and iterate scripts need their own answer words.
export const other = (prompt, opts) => {
  if (opts.agentType === "flow:evaluator") return "CONTINUE";
  if (opts.agentType === "flow:implementer") return /Reproduce this bug/.test(prompt) ? "REPRODUCED: yes" : "FIXED: yes";
  if (opts.agentType === "flow:planner") return "ROOT-CAUSE: the loop in index.js drops the last element of the list";
  return "no findings\nCONFIRMED-BLOCKING: 0";
};
/** `other`, with the read-only gate step answered by the real verify_status (or by a validator with no tool). */
export function gated(r, { env = r.env, hasTools = true, base = other } = {}) {
  const seen = [];
  const fn = (prompt, opts) => {
    if (opts.agentType === "flow:validator" && prompt.includes("VERIFY-STATUS-BEGIN")) {
      if (!hasTools) return "VERIFY-STATUS-BEGIN\nunavailable\nVERIFY-STATUS-END";
      const args = JSON.parse(/[Cc]all verify_status once with (\{[^}]*\})/.exec(prompt)[1]);
      const text = verifyStatusTool(args, { projectDir: r.project, env });
      seen.push({ args, text });
      return `VERIFY-STATUS-BEGIN\n${text}\nVERIFY-STATUS-END`;
    }
    return base(prompt, opts);
  };
  fn.seen = seen;
  return fn;
}

/** The snapshot lines a tester ends its report with, as its brief asks: really taken, so the engine can resolve the ref. */
export const snaps = (r, prompt) => [...prompt.matchAll(/end your report with the line SNAPSHOT (\S+): <SHA>/g)].map((m) => `SNAPSHOT ${m[1]}: ${snapshot(r, m[1])}`);
export const text1 = (t, key) => new RegExp(`^${key}: (.*)$`, "m").exec(t)?.[1];
/** The lines a tester reports from the tools' answers, as its rules say. */
export function reportOf(ran, trust) {
  const verdict = /^verdict: (\S+)/m.exec(ran)?.[1];
  if (!verdict) return ["VERIFY-RUN: refused", `VERIFY-REASON: ${ran.split("\n")[0]}`];
  const flags = /(\d+) trust flag/.exec(trust ?? "")?.[0] ?? "none";
  const folder = text1(ran, "folder");
  const session = text1(ran, "session");
  return [`VERIFY-RUN: ${verdict}`, ...(folder ? [`VERIFY-FOLDER: ${folder}`] : []), ...(session ? [`VERIFY-SESSION: ${session}`] : []), `VERIFY-TRUST: ${flags}`];
}

/**
 * A tester that follows its brief: when the brief asks for verification it calls the same functions the MCP tools call
 * (verify_run, then verify_trust) with the arguments in the brief, reports their words, then snapshots for real.
 * `edit(lines)` rewrites what it reports (a forger's hand); `skipTrust` leaves verify_trust out.
 */
export function faithfulTester(r, { env = r.env, hasTools = true, edit = (l) => l, skipTrust = false } = {}) {
  const seen = [];
  const fn = async (prompt) => {
    const lines = ["checks ran: npm test, exit 0", "PROVED: yes"];
    const ask = /call verify_run with (\{[^}]*\}), then verify_trust with (\{[^}]*\})/.exec(prompt);
    let verify = [];
    if (ask) {
      if (!hasTools) verify = ["VERIFY-RUN: unavailable", "I have no verify tools; the checks ran as plain commands."];
      else {
        const runArgs = JSON.parse(ask[1]);
        const trustArgs = JSON.parse(ask[2]);
        const ran = await shellVerify(runArgs, { projectDir: r.project, env });
        const trust = skipTrust ? undefined : await verifyTrustTool(trustArgs, { projectDir: r.project, env });
        seen.push({ runArgs, trustArgs, ran, trust });
        verify = reportOf(ran, trust);
      }
    }
    return [...lines, ...edit(verify, prompt), ...snaps(r, prompt)].join("\n");
  };
  fn.seen = seen;
  return fn;
}
// Windows paths travel with forward slashes in a brief (the scripts write them so).
export const fwd = (p) => p.replace(/\\/g, "/");
export const reviewInputs = (calls) => calls.filter((c) => c.opts.agentType === "flow:reviewer").map((c) => c.prompt);
export const gateCalls = (calls) => calls.filter((c) => c.opts.agentType === "flow:validator" && c.prompt.includes("VERIFY-STATUS-BEGIN"));
/** One run of a preset with the faithful tester and the real gate. */
export const verified = (name, r, o = {}) => {
  const tester = faithfulTester(r, o.tester);
  const gate = gated(r, o.gate);
  return runFlow(name, o.args ?? ARGS[name](r), { tester, other: gate }).then((x) => ({ ...x, tester, gate }));
};

