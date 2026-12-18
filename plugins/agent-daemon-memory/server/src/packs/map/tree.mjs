// The tracked files of a project, with their blob ids, for the map's anchors (plugin-packs-2 plan 3.4, 4.3). One read-only git call
// through verify/git-safe.mjs (nothing a repository controls can run); a failure or an expired budget is null, never a throw.
//
//   trackedFiles(dir, o)               Map(path -> blobId) of `git ls-files -s` run in `dir` (paths relative to `dir`), or null
//   headSha(dir, o)                    HEAD's commit id, or null
//   resolveAnchor(files, anchor)       the files an anchor names: [] when it names nothing tracked
//   anchorPairs(files, anchors)        [{ path, blob }] for every file an anchor covers, sorted by path (what a section's hash is over)
//   unresolvedAnchors(files, anchors)  the anchors that name no tracked file
//
// An anchor is a tracked file, or a folder (a trailing slash is allowed, not required) with at least one tracked file below it.

import { safeGit } from "../../verify/git-safe.mjs";
import { coveredBy } from "./sections.mjs";

const MIN_MS = 25;
const MAX_OUTPUT = 32 * 1024 * 1024;

export function trackedFiles(dir, { deadline, remainingMs, timeoutMs = 5000, env = process.env, run } = {}) {
  const until = Number.isFinite(deadline) ? deadline : Number.isFinite(remainingMs) ? Date.now() + remainingMs : Infinity;
  const ms = Math.min(timeoutMs, until - Date.now());
  if (!(ms >= MIN_MS) || typeof dir !== "string" || !dir || dir.includes("\0")) return null;
  let out;
  try {
    out = (run ?? safeGit(dir, env))(["ls-files", "-s", "-z"], { timeout: Math.floor(ms), maxBuffer: MAX_OUTPUT });
  } catch {
    return null;
  }
  if (typeof out !== "string") return null;
  const files = new Map();
  for (const rec of out.split("\0")) {
    if (!rec) continue;
    const m = /^(\d{6}) ([0-9a-f]{40,64}) (\d)\t([\s\S]+)$/.exec(rec);
    if (!m) return null;
    if (m[1] === "160000") continue; // a submodule is a commit, not a file the map can anchor to
    if (!files.has(m[4])) files.set(m[4], m[2]);
  }
  return files;
}

/** HEAD's commit id (a full hex id), or null (no commit yet, not a repository, no time left). */
export function headSha(dir, { deadline, remainingMs, timeoutMs = 3000, env = process.env, run } = {}) {
  const until = Number.isFinite(deadline) ? deadline : Number.isFinite(remainingMs) ? Date.now() + remainingMs : Infinity;
  const ms = Math.min(timeoutMs, until - Date.now());
  if (!(ms >= MIN_MS) || typeof dir !== "string" || !dir || dir.includes("\0")) return null;
  try {
    const out = (run ?? safeGit(dir, env))(["rev-parse", "--verify", "-q", "HEAD"], { timeout: Math.floor(ms), maxBuffer: 4096 }).trim();
    return /^[0-9a-f]{40,64}$/.test(out) ? out : null;
  } catch {
    return null;
  }
}

/** The tracked files an anchor covers. */
export function resolveAnchor(files, anchor) {
  const out = [];
  if (!files) return out;
  const a = anchor.replace(/\/+$/, "");
  if (files.has(a)) return [a];
  for (const p of files.keys()) if (coveredBy(p, anchor)) out.push(p);
  return out;
}

export function anchorPairs(files, anchors) {
  const seen = new Map();
  for (const a of anchors) for (const p of resolveAnchor(files, a)) seen.set(p, files.get(p));
  return [...seen.entries()].map(([path, blob]) => ({ path, blob })).sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
}

export const unresolvedAnchors = (files, anchors) => anchors.filter((a) => resolveAnchor(files, a).length === 0);
