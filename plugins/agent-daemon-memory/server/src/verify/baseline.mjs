// The tree a session started on, for the Stop check: the user's own earlier uncommitted edits are not this session's.
//
//   sessionBaseTree(cwd, { env }) -> the tree sha of the working tree when it is dirty, or null when it is clean
//   (a clean tree is its commit: the Stop check then diffs against the session's recorded commit).
//
// Called once, on the session's first prompt (wrapup/hooks.mjs), before the agent has done anything. One git call
// (`status`, through git-safe.mjs) when the tree is clean; the fingerprint's own calls only when it is dirty.
// Bounded by a deadline; any failure is "no baseline" (null), and the check falls back to the commit.

import { safeGit } from "./git-safe.mjs";

const DEADLINE_MS = 1500;

export async function sessionBaseTree(cwd, { env = process.env } = {}) {
  const deadline = Date.now() + DEADLINE_MS;
  try {
    const status = safeGit(cwd, env)(["status", "--porcelain=v1", "-z"], { timeout: DEADLINE_MS });
    if (!status.trim()) return null;
    const { treeOf } = await import("./fingerprint.mjs");
    return treeOf(cwd, { env, deadline });
  } catch {
    return null;
  }
}
