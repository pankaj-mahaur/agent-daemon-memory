// How far the repository has moved since a handoff was written (packs-2 plan 4.2, 3.5): one verdict, computed with git-safe reads under a
// deadline, and `unknown` for anything git cannot answer. Never throws.
//
//   fresh            same branch, same HEAD, same working-tree fingerprint
//   N ahead          same branch, HEAD moved on from the recorded commit (the recorded commit is an ancestor of it)
//   diverged         same branch, but the recorded commit is not an ancestor of HEAD (a rebase, a reset, another history)
//   branch differs   the checkout is on another branch than the record
//   dirty changed    same HEAD, but files changed since (the working-tree fingerprint differs)
//   unknown          git could not say in time (no repository, no time, a commit that is not here)
//
// The fingerprint is git-facts `snapshot` (read-only: it writes nothing, which a hook may call). It compares only with another snapshot
// of the same repository, so a record made with another fingerprint reads as `dirty changed` or `unknown`, never as `fresh` by accident.

import { commitsBetween, isAncestor, snapshot } from "../git-facts.mjs";
import { hashOf } from "./record.mjs";

export const VERDICTS = Object.freeze(["fresh", "ahead", "diverged", "branch differs", "dirty changed", "unknown"]);

/**
 * @param {object} rec   a handoff record
 * @param {string} cwd   the checkout to compare with
 * @param {{ deadline?: number, env?: object }} [o]  deadline: epoch ms (default: 700 ms from now)
 * @returns {{ verdict: string, label: string, ahead?: number, head: string|null, branch: string|null }}
 */
export function driftOf(rec, cwd, o = {}) {
  const deadline = Number.isFinite(o.deadline) ? o.deadline : Date.now() + 700;
  // A git-safe call may take up to about twice its budget (it reads the config, then runs the command), so each call gets half of what is left,
  // and none starts when too little is left: the verdict ends inside the deadline even when every git call is slow.
  const opts = () => ({ deadline: Date.now() + Math.max(0, (deadline - Date.now()) / 2), ...(o.env ? { env: o.env } : {}) });
  const none = { verdict: "unknown", label: "unknown", head: null, branch: null };
  try {
    const f = rec?.facts ?? {};
    const snap = snapshot(cwd, opts());
    if (!snap) return none;
    const nowHead = snap.head;
    const nowBranch = snap.branch;
    if (!nowHead || !f.head) return { ...none, head: nowHead, branch: nowBranch };
    const base = { head: nowHead, branch: nowBranch };
    // (compared by hash of the real name: the stored text is scrubbed, so `feat/bob@example.com` is stored as `feat/bob@[email]`)
    const sameBranch = f.branchHash ? f.branchHash === hashOf(nowBranch) : (f.branch ?? null) === nowBranch;
    if (!sameBranch) return { verdict: "branch differs", label: "branch differs", ...base };
    if (nowHead !== f.head) {
      const anc = isAncestor(cwd, f.head, nowHead, opts());
      if (anc === true) {
        const n = commitsBetween(cwd, f.head, nowHead, opts());
        return n === null ? { verdict: "ahead", label: "ahead", ...base } : { verdict: "ahead", label: `${n} ahead`, ahead: n, ...base };
      }
      if (anc === false) return { verdict: "diverged", label: "diverged", ...base };
      return { verdict: "unknown", label: "unknown", ...base };
    }
    if (!f.dirtyHash) return { verdict: "unknown", label: "unknown", ...base };
    return snap.hash === f.dirtyHash ? { verdict: "fresh", label: "fresh", ...base } : { verdict: "dirty changed", label: "dirty changed", ...base };
  } catch {
    return none;
  }
}

/** Is this verdict one a `clear` start may still show a handoff under? Only when git said the history is the same: `unknown` is not "fresh". */
export const keepsOnClear = (verdict) => verdict === "fresh" || verdict === "ahead" || verdict === "dirty changed";
