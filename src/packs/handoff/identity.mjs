// Which worktree and branch a folder is: the three things a handoff is keyed by (record.mjs repoKeyOf). Two git-safe reads, each on the
// caller's deadline; null when the folder is not in a git repository (or git cannot say in time).

import { branch, repoDirs } from "../git-facts.mjs";
import { repoKeyOf } from "./record.mjs";

/** → { commonDir, worktree, branch, key } | null. A detached HEAD has branch null (and its own key). */
export function identityOf(cwd, o = {}) {
  const opts = { ...(Number.isFinite(o.deadline) ? { deadline: o.deadline } : { remainingMs: 700 }), ...(o.env ? { env: o.env } : {}) };
  const dirs = repoDirs(cwd, opts);
  if (!dirs) return null;
  const id = { commonDir: dirs.commonDir, worktree: dirs.worktree, branch: branch(cwd, opts) };
  return { ...id, key: repoKeyOf(id) };
}
