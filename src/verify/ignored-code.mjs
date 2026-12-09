// Code files git ignores, found by time: a new .py under an ignored folder, a script named in .git/info/exclude.
// The tree fingerprint (fingerprint.mjs) is `git add -A`, which leaves ignored files out, so an agent that writes
// its change to an ignored path would leave the tree unchanged. The Stop check asks here when the tree shows nothing.
//
//   ignoredCodeSince(dir, sinceMs, { env, deadline, isCode }) -> the repo-relative code files modified after `sinceMs`
//   that git ignores. node_modules and .git are never entered; the walk is bounded (entries and time).

import fs from "node:fs";
import path from "node:path";
import { safeGit } from "./git-safe.mjs";

const SKIP = new Set(["node_modules", ".git"]);
const MAX_ENTRIES = 30000;

export function ignoredCodeSince(dir, sinceMs, { env = process.env, deadline = Infinity, isCode = () => true } = {}) {
  const candidates = [];
  let seen = 0;
  const walk = (d, depth) => {
    if (depth > 12 || seen > MAX_ENTRIES || Date.now() > deadline) return;
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      seen++;
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(full, depth + 1);
      } else if (e.isFile()) {
        const rel = path.relative(dir, full).split(path.sep).join("/");
        if (!isCode(rel)) continue;
        try {
          if (fs.statSync(full).mtimeMs > sinceMs) candidates.push(rel);
        } catch {}
      }
    }
  };
  walk(dir, 0);
  if (!candidates.length || Date.now() > deadline) return [];
  // Which of them does git ignore? (One call: check-ignore prints the ignored ones.)
  try {
    const out = safeGit(dir, env)(["check-ignore", "-z", "--stdin"], { input: candidates.join("\0") + "\0", timeout: Math.max(1, Math.min(10000, deadline - Date.now())) });
    return out.split("\0").filter(Boolean);
  } catch (e) {
    // exit 1: none of them is ignored
    return [];
  }
}
