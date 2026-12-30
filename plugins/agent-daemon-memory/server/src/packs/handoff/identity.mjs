// Which worktree and branch a folder is: the three things a handoff is keyed by (record.mjs repoKeyOf). Two git-safe reads, each on the
// caller's deadline; null when the folder is not in a git repository (or git cannot say in time).

import { branchInTime, repoDirs } from "../git-facts.mjs";
import { repoKeyOf } from "./record.mjs";

/** → { commonDir, worktree, branch, key } | null. A detached HEAD has branch null (and its own key).
 *  Budget: `deadline`, or `remainingMs` for both reads together; with neither, 700 ms per read. */
export function identityOf(cwd, o = {}) {
  const deadline = Number.isFinite(o.deadline) ? o.deadline : Number.isFinite(o.remainingMs) ? Date.now() + o.remainingMs : null;
  const opts = { ...(deadline !== null ? { deadline } : { remainingMs: 700 }), ...(o.env ? { env: o.env } : {}) };
  const dirs = repoDirs(cwd, opts);
  if (!dirs) return null;
  const branch = branchInTime(cwd, opts);
  if (branch === undefined) return null;
  const id = { commonDir: dirs.commonDir, worktree: dirs.worktree, branch };
  return { ...id, key: repoKeyOf(id) };
}
