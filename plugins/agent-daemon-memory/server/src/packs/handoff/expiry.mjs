// Early expiry (packs-2 plan 4.2): a handoff is hidden or removed before its 3 and 7 days when the work it describes has gone.
//   - hidden at session start: the checkout has diverged from the recorded commit (a rebase, a reset) and the record is older than 12 hours
//   - removed: the branch it names no longer exists in the repository (git-safe read, on the caller's deadline); pinned records stay
// Age-based expiry and the per-key cap live in record.mjs (sweep). Cleanup runs when a draft is written (and from the CLI), never on a read,
// never at session start and never at SessionEnd.

import { branchExists } from "../git-facts.mjs";
import { FRESH_MS, listKey, parseName, namesFor, readNamed, removeRecord } from "./record.mjs";
import { listRecords } from "../store.mjs";
import { HANDOFF_STORE } from "./record.mjs";

/** Should a session-start line be hidden because the checkout diverged from this record? */
export const hiddenByDrift = (rec, drift, now = Date.now()) => drift?.verdict === "diverged" && now - rec.capturedAt >= FRESH_MS && rec.pinned !== true;

/**
 * Remove the unpinned records of this project folder whose branch is gone (a branch that was merged and deleted). A record with no branch
 * (a detached HEAD), a pinned one, one that does not verify and one git cannot judge in time stay. → how many were removed.
 */
export function sweepGoneBranches(root, projectKey, cwd, { ownKey = null, deadline, env } = {}) {
  let removed = 0;
  try {
    const seen = new Set();
    for (const name of listRecords(root, HANDOFF_STORE, projectKey)) {
      const p = parseName(name);
      if (!p || p.key === ownKey || seen.has(p.key)) continue;
      seen.add(p.key);
      for (const n of namesFor(root, projectKey, p.key)) {
        const r = readNamed(root, projectKey, n);
        if (!r.ok || r.rec.pinned === true || !r.rec.facts.branch) continue;
        if (branchExists(cwd, r.rec.facts.branch, { ...(deadline ? { deadline } : { remainingMs: 300 }), ...(env ? { env } : {}) }) === false && removeRecord(root, projectKey, n)) removed++;
      }
    }
  } catch {
    // cleanup never breaks a read
  }
  return removed;
}

export { listKey };
