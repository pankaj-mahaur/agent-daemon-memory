// Read-only verify status for a project: the last run's verdict (last-run.json, written
// by `verify run`), the summary path, and the newest recorded test run (the opt-in
// recorder's evidence). The verify_status MCP tool and `verify status` print this.
// An agent checks it before it says a change is done.

import fs from "node:fs";
import path from "node:path";
import { getRunState, readableState, summaryPath, verifyDir } from "./state.mjs";
import { listWorktrees, samePath, worktreeOf } from "./worktree.mjs";
import { treeOf, treeOfRef } from "./fingerprint.mjs";

export const LAST_RUN_FILE = "last-run.json";
export const lastRunPath = (cwd, opts) => path.join(verifyDir(cwd, opts), LAST_RUN_FILE);
// The last verify_trust for a folder (written by the tool): its flag count, the base and the tree it looked at.
export const TRUST_FILE = "last-trust.json";
export const lastTrustPath = (cwd, opts) => path.join(verifyDir(cwd, opts), TRUST_FILE);

const readJson = (f) => {
  try {
    return readableState(JSON.parse(fs.readFileSync(f, "utf8")));
  } catch {
    return null;
  }
};

function newestRecorded(cwd, opts) {
  const dir = path.join(verifyDir(cwd, opts), "evidence");
  let best = null;
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return null;
  }
  for (const n of names.sort().reverse()) {
    const e = readJson(path.join(dir, n));
    if (e?.budget !== "recorder") continue;
    const r = e.results?.[0];
    if (r) best = { at: e.at, status: r.status, exitCode: r.exitCode, counts: r.counts, command: r.commands?.[0] ?? null };
    break;
  }
  return best;
}

/** How a verdict reads in a status line: the plain ones in capitals, "counts-unknown" as what it is. */
const SHOWN = { "counts-unknown": "RAN, EXIT 0, COUNTS UNKNOWN" };
export const verdictLabel = (v) => SHOWN[v] ?? String(v).toUpperCase();

/**
 * The newest last-run.json of a linked worktree of cwd's repository: found through
 * `git worktree list`, accepted only when the run recorded `worktreeOf` as this repository's.
 */
function newestWorktreeRun(cwd, { env, now }) {
  const main = worktreeOf(cwd, env);
  if (!main) return null;
  const mine = listWorktrees(cwd, env);
  let best = null;
  for (const wt of mine) {
    if (samePath(wt, path.resolve(cwd))) continue;
    const run = readJson(lastRunPath(wt, { env }));
    if (!run?.verdict || typeof run.at !== "number" || !samePath(run.worktreeOf, main)) continue;
    if (!best || run.at > best.at) best = { ...run, worktree: wt };
  }
  return best && { ...best, ago: now - best.at };
}

const ago = (ms) => (ms < 90_000 ? `${Math.round(ms / 1000)} s ago` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} min ago` : `${Math.round(ms / 3_600_000)} h ago`);

/**
 * The engine's own record of a folder, as `key: value` lines a reader can compare without trusting anyone's
 * summary of it (the flows gate reads these): the last run's verdict, folder, session and tree fingerprint, the
 * last verify_trust's flag count, base and tree, and, when the caller names the tree it expects (a ref or sha),
 * whether each record is for that tree. A run counts as for a tree only when the tree is the one it STARTED on (treeBefore): the tree it left may hold what the repo's own tests wrote.
 */
function recordLines(cwd, run, { env, expect, expectTree }) {
  const trust = readJson(lastTrustPath(cwd, { env }));
  const t = (v) => (typeof v === "string" && v ? v : "none");
  const L = [`record-verdict: ${run?.verdict ?? "none"}`];
  if (run) {
    L.push(`record-folder: ${run.cwd ?? cwd}`, `record-session: ${t(run.session ?? run.sessionId)}`, `record-tree: ${t(run.tree)}`, `record-at: ${run.at}`);
  }
  const flags = Number.isInteger(trust?.flags) && trust.code !== 2 ? trust.flags : null;
  L.push(`trust-flags: ${flags ?? "unknown"}`, `trust-base: ${t(trust?.base)}`, `trust-tree: ${t(trust?.tree)}`);
  if (expect !== undefined) {
    L.push(`expect-tree: ${t(expectTree)}`);
    const runOk = run?.treeBefore != null && expectTree != null && run.treeBefore === expectTree;
    L.push(`fingerprint: ${expectTree == null ? "unknown (the expected tree could not be read)" : !run ? "unknown (no run)" : run.treeBefore == null ? "unknown (the run has no fingerprint)" : runOk ? "match" : "stale (the run was on another tree)"}`);
    L.push(`trust-fingerprint: ${expectTree == null || !trust ? "unknown" : trust.tree != null && trust.tree === expectTree ? "match" : "stale"}`);
  }
  return L;
}

/** @returns {{verdict: string|null, at: number|null, budget?: string, mode?: string, summary: string, recorded: object|null, text: string}} */
export function verifyStatus(cwd, { env = process.env, session = null, now = Date.now(), worktrees = false, bound = false, expect } = {}) {
  const opts = { env };
  // A bound read (a flows run's) takes the folder's own last-run.json, never a session's state, and prints the record lines.
  const found = (!bound && session && getRunState(cwd, session, { env, now })) || readJson(lastRunPath(cwd, opts));
  // A file of another shape (a newer or older plugin's) that lacks what is read here counts as no run.
  const run = typeof found?.verdict === "string" && typeof found.at === "number" ? found : null;
  const summary = run?.sessionSummary || summaryPath(cwd, opts);
  const recorded = newestRecorded(cwd, opts);
  const L = [];
  if (!run?.verdict) L.push(`No verify run for ${cwd} yet. Nothing is verified: run verify-run before saying the change is done.`);
  else {
    const pass = run.verdict === "pass";
    L.push(`Last verify run: ${verdictLabel(run.verdict)} (${ago(now - run.at)}, budget ${run.budget ?? "?"}${run.mode ? `, mode ${run.mode}` : ""}).${pass ? "" : " This is not a pass."}`);
    L.push(`Summary: ${summary}`);
    L.push("If code changed after that run, run it again before saying the change is done.");
    // Is the tree still the one the checks started on? A run is for the code it ran on, not for later edits.
    if (!bound) {
      const now_ = run.treeBefore ? treeOf(cwd, { env }) : null;
      if (!run.treeBefore) L.push("Tree: unknown (that run recorded no fingerprint): treat it as stale and run verify-run again.");
      else if (!now_) L.push("Tree: unknown (the working tree could not be fingerprinted): treat the run as stale.");
      else if (now_ === run.treeBefore) L.push("Tree: unchanged since that run's checks started.");
      else L.push("Stale: the working tree is not the one that run's checks started on (code changed since, or the checks wrote files). Its verdict is for the earlier code, not this one: run verify-run again.");
    }
  }
  // A project-level status (no cwd) also names the newest run in a linked worktree: that is where a flows run works.
  const wtRun = worktrees ? newestWorktreeRun(cwd, { env, now }) : null;
  if (wtRun) L.push(`Latest run in worktree ${wtRun.worktree}: ${verdictLabel(wtRun.verdict)} (${ago(wtRun.ago)}, budget ${wtRun.budget ?? "?"}${wtRun.mode ? `, mode ${wtRun.mode}` : ""}).${wtRun.verdict === "pass" ? "" : " This is not a pass."}`);
  if (recorded) {
    const c = recorded.counts;
    L.push(`Last recorded test run (agent-run, unverified: the agent's own command, not a verify run): ${recorded.status}${recorded.exitCode != null ? `, exit ${recorded.exitCode}` : ""}${c ? `, ${c.passed} passed, ${c.failed} failed` : ""} (${ago(now - recorded.at)}).`);
  }
  if (bound) L.push(...recordLines(cwd, run, { env, expect, expectTree: expect === undefined ? null : treeOfRef(cwd, expect, { env }) }));
  return { verdict: run?.verdict ?? null, at: run?.at ?? null, budget: run?.budget, mode: run?.mode, summary, recorded, worktreeRun: wtRun, text: L.join("\n") };
}
