// Read-only verify status for a project: the last run's verdict (last-run.json, written
// by `verify run`), the summary path, and the newest recorded test run (the opt-in
// recorder's evidence). The verify_status MCP tool and `verify status` print this.
// An agent checks it before it says a change is done.

import fs from "node:fs";
import path from "node:path";
import { getRunState, readableState, summaryPath, verifyDir } from "./state.mjs";
import { listWorktrees, samePath, worktreeOf } from "./worktree.mjs";

export const LAST_RUN_FILE = "last-run.json";
export const lastRunPath = (cwd, opts) => path.join(verifyDir(cwd, opts), LAST_RUN_FILE);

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

/** @returns {{verdict: string|null, at: number|null, budget?: string, mode?: string, summary: string, recorded: object|null, text: string}} */
export function verifyStatus(cwd, { env = process.env, session = null, now = Date.now(), worktrees = false } = {}) {
  const opts = { env };
  const found = (session && getRunState(cwd, session, { env, now })) || readJson(lastRunPath(cwd, opts));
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
  }
  // A project-level status (no cwd) also names the newest run in a linked worktree: that is where a flows run works.
  const wtRun = worktrees ? newestWorktreeRun(cwd, { env, now }) : null;
  if (wtRun) L.push(`Latest run in worktree ${wtRun.worktree}: ${verdictLabel(wtRun.verdict)} (${ago(wtRun.ago)}, budget ${wtRun.budget ?? "?"}${wtRun.mode ? `, mode ${wtRun.mode}` : ""}).${wtRun.verdict === "pass" ? "" : " This is not a pass."}`);
  if (recorded) {
    const c = recorded.counts;
    L.push(`Last recorded test run (agent-run, unverified: the agent's own command, not a verify run): ${recorded.status}${recorded.exitCode != null ? `, exit ${recorded.exitCode}` : ""}${c ? `, ${c.passed} passed, ${c.failed} failed` : ""} (${ago(now - recorded.at)}).`);
  }
  return { verdict: run?.verdict ?? null, at: run?.at ?? null, budget: run?.budget, mode: run?.mode, summary, recorded, worktreeRun: wtRun, text: L.join("\n") };
}
