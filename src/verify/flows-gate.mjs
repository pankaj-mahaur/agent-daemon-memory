// The folder rule for a flows run's calls to the verify tools. A tool can't tell who calls it, so a flows
// call names its run: `run: <run id>`. The run's own record (<ad root>/flows/runs/.../run.json, written by
// the main thread's `flows state`, which the run guard denies to every agent) is the marker. A call that
// names a run may work in that run's workspace and nowhere else: no cwd, the project's own folder, another
// worktree, a path that only resolves to the workspace through a link, a run that is not live (for a run or a
// trust check), or one of another repository are all refused. A call that names no run keeps the ordinary
// rule (worktree.mjs); its record lands in its own folder, so it can never be read as the run's.
//
//   resolveFlowsCwd(run, cwd, projectDir, {env, live}) -> { ok: true, dir, worktree: true, run } | { ok: false, error }

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { commonDir, resolveVerifyCwd, samePath } from "./worktree.mjs";

// The memory server ships no flows code, so the two facts read from flows' own files are spelled here: the run id
// shape (flows/guard.mjs RUN_ID) and the folder of the run records (flowsDir); a test keeps them equal.
export const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9-]{5,63}$/;
export const flowsDir = (root) => path.join(root, "flows");
// verify_run and verify_trust work in a run that is running; verify_status also reads a finished one.
const LIVE = ["running"];
const READABLE = ["running", "paused", "interrupted", "done", "unapplied", "applied"];

const refuse = (why) => ({ ok: false, error: `cwd refused: ${why}. A flows run verifies in its own workspace only: pass the run's workspace as cwd and the run id as run.` });
const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
};

/** The run's own record, found by id across repositories (the main thread wrote it), or null. */
function runRecord(root, runId) {
  const base = path.join(flowsDir(root), "runs");
  let repos = [];
  try {
    repos = fs.readdirSync(base);
  } catch {
    return null;
  }
  for (const r of repos) {
    try {
      return JSON.parse(fs.readFileSync(path.join(base, r, runId, "run.json"), "utf8"));
    } catch {}
  }
  return null;
}

export function resolveFlowsCwd(runId, cwd, projectDir, { env = process.env, live = true, root = adRoot({ env }) } = {}) {
  if (typeof runId !== "string" || !RUN_ID.test(runId)) return refuse("run is not a flows run id");
  if (cwd === undefined || cwd === null || cwd === "") return refuse(`flows run ${runId} gave no cwd, and a flows call never falls back to the project's folder`);
  const rec = runRecord(root, runId);
  if (!rec) return refuse(`there is no flows run ${runId}`);
  // `workspace` is where the run's edits go; a record from before the rename calls it `mode`.
  if (rec?.runId !== runId || (rec.workspace ?? rec.mode) !== "workspace" || typeof rec.W !== "string") return refuse(`flows run ${runId} has no workspace`);
  if (!(live ? LIVE : READABLE).includes(rec.state)) return refuse(`flows run ${runId} is ${rec.state}, not ${live ? "running" : "a run with a workspace"}`);
  const project = projectDir ? real(projectDir) : null;
  const common = project ? commonDir(project, env) : null;
  if (!common || !rec.common || !samePath(common, real(rec.common))) return refuse(`flows run ${runId} belongs to another repository`);
  // The ordinary gate first (a linked worktree of this repository), then: it must be exactly this run's workspace.
  const where = resolveVerifyCwd(cwd, projectDir, { env });
  if (!where.ok) return where;
  const W = real(path.resolve(rec.W));
  if (!where.worktree || !W || !samePath(where.dir, W)) return refuse(`${JSON.stringify(String(cwd).slice(0, 200))} is not flows run ${runId}'s workspace`);
  return { ok: true, dir: where.dir, worktree: true, run: runId };
}
