// Read-only verify status for a project: the last run's verdict (last-run.json, written
// by `verify run`), the summary path, and the newest recorded test run (the opt-in
// recorder's evidence). The verify_status MCP tool and `verify status` print this.
// An agent checks it before it says a change is done.

import fs from "node:fs";
import path from "node:path";
import { getRunState, readableState, summaryPath, verifyDir } from "./state.mjs";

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

const ago = (ms) => (ms < 90_000 ? `${Math.round(ms / 1000)} s ago` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} min ago` : `${Math.round(ms / 3_600_000)} h ago`);

/** @returns {{verdict: string|null, at: number|null, budget?: string, mode?: string, summary: string, recorded: object|null, text: string}} */
export function verifyStatus(cwd, { env = process.env, session = null, now = Date.now() } = {}) {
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
    L.push(`Last verify run: ${run.verdict.toUpperCase()} (${ago(now - run.at)}, budget ${run.budget ?? "?"}${run.mode ? `, mode ${run.mode}` : ""}).${pass ? "" : " This is not a pass."}`);
    L.push(`Summary: ${summary}`);
    L.push("If code changed after that run, run it again before saying the change is done.");
  }
  if (recorded) {
    const c = recorded.counts;
    L.push(`Last recorded test run (agent-run, unverified: the agent's own command, not a verify run): ${recorded.status}${recorded.exitCode != null ? `, exit ${recorded.exitCode}` : ""}${c ? `, ${c.passed} passed, ${c.failed} failed` : ""} (${ago(now - recorded.at)}).`);
  }
  return { verdict: run?.verdict ?? null, at: run?.at ?? null, budget: run?.budget, mode: run?.mode, summary, recorded, text: L.join("\n") };
}
