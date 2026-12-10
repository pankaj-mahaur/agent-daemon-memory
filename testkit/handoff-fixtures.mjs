// Fixtures for the handoff pack's tests: a real temp git repository, an ad root of its own, and facts read from the repository the way a
// draft reads them (packs/git-facts.mjs), so a record in a test is one the real code could have written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, tmpDir } from "./verify-fixtures.mjs";
import { remoteHost, repoDirs, snapshot } from "../src/packs/git-facts.mjs";
import { buildRecord, repoKeyOf, saveRecord } from "../src/packs/handoff/record.mjs";

export { cleanup, git } from "./verify-fixtures.mjs";

/** A repository with two commits on `main`. */
export function newRepo(prefix = "ad-handoff-") {
  const dir = path.join(tmpDir(prefix), "r");
  fs.mkdirSync(dir);
  git(dir, ["init", "-q", "-b", "main"]);
  fs.writeFileSync(path.join(dir, "a.txt"), "one\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "one"]);
  fs.writeFileSync(path.join(dir, "b.txt"), "two\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "two"]);
  return dir;
}

/** A fresh ad root (outside the repository) and the env that names it. */
export function newRoot(prefix = "ad-handoff-root-") {
  const base = tmpDir(prefix);
  const root = path.join(base, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { root, env: { ...process.env, AD_ROOT: root, HOME: base, USERPROFILE: base } };
}

/** The facts of a repository right now, as a draft would collect them (no verify state, no plan). */
export function liveFacts(dir, extra = {}) {
  const snap = snapshot(dir);
  const dirs = repoDirs(dir);
  return {
    head: snap.head,
    branch: snap.branch,
    dirtyHash: snap.hash,
    fileCount: snap.files.length,
    dirtyFiles: snap.files.map((d) => d.path),
    changedFiles: [],
    remote_host: remoteHost(dir),
    worktree: dirs.worktree,
    commonDir: dirs.commonDir,
    ...extra,
  };
}

/** Write a draft for `dir` into `root` → { name, rec, key, projectKey }. */
export function draftFor(dir, root, { projectKey = "prj_TEST", now = Date.now(), facts = {}, session = "sess-1", host = "claude", source = "stop", ...rest } = {}) {
  const f = liveFacts(dir, facts);
  const key = repoKeyOf({ commonDir: f.commonDir, worktree: f.worktree, branch: f.branch });
  const rec = buildRecord({ session, host, source, facts: f, now, ...rest });
  const { name } = saveRecord(root, projectKey, key, rec, { now });
  return { name, rec, key, projectKey };
}

export const tmpHome = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-handoff-home-")));
