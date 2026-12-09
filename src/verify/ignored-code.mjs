// Code files git ignores, found by time: a new .py named by an ignore pattern, a script listed in .git/info/exclude.
// The tree fingerprint (fingerprint.mjs) is `git add -A`, which leaves ignored files out, so an agent that writes
// its change to an ignored path would leave the tree unchanged. The Stop check asks here when the tree shows nothing.
//
//   ignoredCodeSince(dir, sinceMs, { env, deadline, isCode }) -> repo-relative code files modified after `sinceMs`
//
// `git ls-files -z -o -i --exclude-standard --directory` lists the ignored files and, collapsed, the ignored folders.
// A whole ignored folder is build output or a dependency folder by definition (htmlcov, .venv, .tox, site-packages,
// packages/*/dist, storybook-static ...) and is dropped, except when it is ignored by .git/info/exclude (the user's or
// an agent's private list, not the project's own): those are searched. Individual ignored files stay: their folder is
// not ignored. node_modules and .git are never entered.
//
// A limit, said in docs/verification.md: it goes by modification time. `tar x`, `cp -p` and `touch -d` can give a file
// an old time and slip past it. No digest snapshots are kept.

import fs from "node:fs";
import path from "node:path";
import { safeGit } from "./git-safe.mjs";

const MAX_ENTRIES = 30000;

export function ignoredCodeSince(dir, sinceMs, { env = process.env, deadline = Infinity, isCode = () => true } = {}) {
  const left = () => Math.max(1, Math.min(10000, deadline - Date.now()));
  let listed;
  const git = safeGit(dir, env);
  try {
    listed = git(["ls-files", "-z", "-o", "-i", "--exclude-standard", "--directory"], { timeout: left(), maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
  } catch {
    return [];
  }
  const files = listed.filter((p) => !p.endsWith("/"));
  const folders = listed.filter((p) => p.endsWith("/"));
  const found = [];
  const recent = (rel) => {
    try {
      return fs.statSync(path.join(dir, rel)).mtimeMs > sinceMs;
    } catch {
      return false;
    }
  };
  for (const rel of files) if (isCode(rel) && !/(?:^|\/)(?:node_modules|\.git)\//.test(rel) && recent(rel)) found.push(rel);
  // Ignored folders: only those the exclude file names are searched.
  if (folders.length && Date.now() < deadline) {
    let excluded = [];
    try {
      let out = git(["check-ignore", "-v", "-z", "--stdin"], { input: folders.join("\0") + "\0", timeout: left() }).split("\0");
      if (out.at(-1) === "") out.pop();
      // -v -z prints four fields per path: source, line, pattern, path
      for (let i = 0; i + 3 < out.length; i += 4) if (/(?:^|[\\/])info[\\/]exclude$/.test(out[i])) excluded.push(out[i + 3]);
    } catch {
      excluded = [];
    }
    let seen = 0;
    const walk = (rel, depth) => {
      if (depth > 12 || seen > MAX_ENTRIES || Date.now() > deadline) return;
      let ents;
      try {
        ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of ents) {
        seen++;
        const r = `${rel}${e.name}`;
        if (e.isDirectory()) {
          if (e.name !== "node_modules" && e.name !== ".git") walk(`${r}/`, depth + 1);
        } else if (e.isFile() && isCode(r) && recent(r)) found.push(r);
      }
    };
    for (const f of excluded) walk(f.endsWith("/") ? f : `${f}/`, 0);
  }
  return found;
}
