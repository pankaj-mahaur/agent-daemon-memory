// H1: the two reads the handoff relies on (packs/git-facts.mjs repoDirs, snapshot) on a real repository: one call for the folders, a read-only
// fingerprint that changes with the tree and not with time, the branch from the status header, and the small helpers.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, git, newRepo } from "../testkit/handoff-fixtures.mjs";
import { branch, branchExists, commitsBetween, head, remoteHost, repoDirs, snapshot, statusFiles, worktree } from "../src/packs/git-facts.mjs";

after(cleanup);

test("repoDirs: common dir and top folder, the same common dir for a linked worktree", () => {
  const dir = newRepo();
  const wt = path.join(path.dirname(dir), "wt");
  git(dir, ["worktree", "add", "-q", "-b", "side", wt]);
  const a = repoDirs(dir);
  const b = repoDirs(wt);
  assert.equal(a.commonDir, b.commonDir);
  assert.equal(a.worktree, fs.realpathSync.native(dir));
  assert.equal(b.worktree, fs.realpathSync.native(wt));
  assert.equal(repoDirs(path.dirname(dir)), null);
  assert.equal(worktree(wt), b.worktree);
});

test("snapshot: head, branch, listed files and a fingerprint that follows the tree", () => {
  const dir = newRepo();
  const s0 = snapshot(dir);
  assert.equal(s0.branch, "main");
  assert.equal(s0.head, head(dir));
  assert.deepEqual(s0.files, []);
  assert.equal(snapshot(dir).hash, s0.hash, "same tree, same fingerprint");
  fs.writeFileSync(path.join(dir, "a.txt"), "changed\n");
  fs.writeFileSync(path.join(dir, "u.txt"), "u\n");
  const s1 = snapshot(dir);
  assert.deepEqual(s1.files.map((f) => `${f.status}:${f.path}`).sort(), ["?:u.txt", "M:a.txt"]);
  assert.notEqual(s1.hash, s0.hash);
  assert.deepEqual(statusFiles(dir).map((f) => f.path).sort(), ["a.txt", "u.txt"]);
  fs.writeFileSync(path.join(dir, "a.txt"), "changed again\n");
  assert.notEqual(snapshot(dir).hash, s1.hash);
  git(dir, ["checkout", "-q", "--detach"]);
  assert.equal(snapshot(dir).branch, null);
  assert.equal(branch(dir), null);
});

test("snapshot: a repository with no commit yet, a folder that is not a repository, no time", () => {
  const dir = path.join(path.dirname(newRepo()), "empty");
  fs.mkdirSync(dir);
  git(dir, ["init", "-q", "-b", "trunk"]);
  const s = snapshot(dir);
  assert.equal(s.head, null);
  assert.equal(s.branch, "trunk");
  assert.equal(snapshot(path.dirname(dir)), null);
  assert.equal(snapshot(dir, { deadline: Date.now() - 5 }), null);
});

test("branchExists, commitsBetween, remoteHost (host only, no credentials)", () => {
  const dir = newRepo();
  assert.equal(branchExists(dir, "main"), true);
  assert.equal(branchExists(dir, "nope"), false);
  assert.equal(branchExists(dir, "-x"), null);
  assert.equal(commitsBetween(dir, "HEAD~1", "HEAD"), 1);
  assert.equal(remoteHost(dir), null);
  git(dir, ["remote", "add", "origin", "https://user:tok3n@Git.Example.com:8443/o/r.git"]);
  assert.equal(remoteHost(dir), "git.example.com");
  git(dir, ["remote", "set-url", "origin", "git@github.com:o/r.git"]);
  assert.equal(remoteHost(dir), "github.com");
});
