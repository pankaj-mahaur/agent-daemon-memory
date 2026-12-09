// Git facts for the collector, through a trusted git only (memory/git-tracked.mjs: a
// root-owned git at a fixed place, or the one the user's own terminal found), never one
// found on the agent's PATH (L7 D12b). The head of a checkout is read from its files, with no
// process at all, so the prompt hook can record it.

import fs from "node:fs";
import path from "node:path";
import { trustedGit, setGitFinder } from "../memory/git-tracked.mjs";
import { execFileSyncNoShell } from "../safe-spawn.mjs";
import { readSmall, repoRoot } from "../memory/repo-head.mjs";

export { setGitFinder };

/** The commit a checkout is at (40 hex), read from .git/HEAD and its ref. No process. → sha or null. */
export function headSha(cwd) {
  try {
    const root = repoRoot(cwd);
    if (!root) return null;
    const gitDir = path.join(root, ".git");
    let st;
    try {
      st = fs.statSync(gitDir);
    } catch {
      return null;
    }
    if (!st.isDirectory()) return null; // a worktree's pointer file: not followed here
    const head = (readSmall(path.join(gitDir, "HEAD"), 512) ?? "").trim();
    if (/^[0-9a-f]{40}$/.test(head)) return head;
    const ref = /^ref:\s*(\S+)/.exec(head)?.[1];
    if (!ref || ref.includes("..")) return null;
    const loose = (readSmall(path.join(gitDir, ref), 128) ?? "").trim();
    if (/^[0-9a-f]{40}$/.test(loose)) return loose;
    const packed = readSmall(path.join(gitDir, "packed-refs"), 1024 * 1024) ?? "";
    const m = new RegExp(`^([0-9a-f]{40}) ${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m").exec(packed);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Run git in a folder → stdout (capped), or null when git can't run. Never throws. */
export function git(cwd, args, { timeout = 4000, max = 200_000 } = {}) {
  const cmd = trustedGit();
  if (!cmd) return null;
  try {
    const out = execFileSyncNoShell(cmd, ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", ...args], { cwd, encoding: "utf8", timeout, maxBuffer: 4 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    return String(out).slice(0, max);
  } catch {
    return null;
  }
}

/**
 * What changed since the session began: `git diff --stat` from the recorded head (else the
 * working tree against HEAD), the files git shows changed (`--name-only`, with untracked ones),
 * and whether the head moved (a commit was made).
 * @returns {{stat:string, files:string[], headMoved:boolean}|null}
 */
export function changedSince(cwd, startHead) {
  const now = headSha(cwd);
  if (!now && !startHead) return null;
  const base = startHead && /^[0-9a-f]{40}$/.test(startHead) ? startHead : "HEAD";
  const stat = git(cwd, ["diff", "--stat=100", "--no-color", base, "--"]);
  const names = git(cwd, ["diff", "--name-only", base, "--"]);
  const untracked = git(cwd, ["ls-files", "--others", "--exclude-standard"]);
  if (stat === null && names === null) return null;
  const files = [...new Set([...(names ?? "").split("\n"), ...(untracked ?? "").split("\n")].map((l) => l.trim()).filter(Boolean))].slice(0, 400);
  return { stat: (stat ?? "").trim().split("\n").slice(-40).join("\n"), files, headMoved: Boolean(startHead && now && startHead !== now) };
}
