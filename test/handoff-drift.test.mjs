// H1: the drift verdict (packs/handoff/drift.mjs) against a real repository: fresh, N ahead, diverged, branch differs, dirty changed,
// and unknown when git has no time. Real git, through the git-safe reads.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, draftFor, git, newRepo, newRoot } from "../testkit/handoff-fixtures.mjs";
import { driftOf as driftIn, keepsOnClear } from "../src/packs/handoff/drift.mjs";

// Git gets twenty seconds here, not the 700 ms of a hook: these tests ask for the answer, on a runner that may be busy.
const driftOf = (rec, dir, o) => driftIn(rec, dir, { deadline: Date.now() + 20_000, ...o });

after(cleanup);

test("fresh: nothing moved since the draft", () => {
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  const d = driftOf(rec, dir);
  assert.equal(d.verdict, "fresh");
  assert.equal(d.label, "fresh");
});

test("fresh with a dirty tree that did not change since; dirty changed once a file does", () => {
  const dir = newRepo();
  fs.writeFileSync(path.join(dir, "a.txt"), "edited\n");
  fs.writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const { rec } = draftFor(dir, newRoot().root);
  assert.equal(driftOf(rec, dir).verdict, "fresh");
  assert.equal(rec.facts.fileCount, 2);
  fs.writeFileSync(path.join(dir, "a.txt"), "edited again, longer\n");
  assert.equal(driftOf(rec, dir).verdict, "dirty changed");
});

test("N ahead: commits since, counted", () => {
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  for (const f of ["c.txt", "d.txt"]) {
    fs.writeFileSync(path.join(dir, f), f);
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", f]);
  }
  const d = driftOf(rec, dir);
  assert.equal(d.verdict, "ahead");
  assert.equal(d.ahead, 2);
  assert.equal(d.label, "2 ahead");
});

test("diverged: a reset to another history; keepsOnClear says no", () => {
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  git(dir, ["reset", "-q", "--hard", "HEAD~1"]);
  fs.writeFileSync(path.join(dir, "other.txt"), "x");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "other"]);
  const d = driftOf(rec, dir);
  assert.equal(d.verdict, "diverged");
  assert.equal(keepsOnClear(d.verdict), false);
  assert.equal(keepsOnClear("fresh"), true);
  assert.equal(keepsOnClear("2 ahead".includes("ahead") ? "ahead" : ""), true);
});

test("branch differs: the checkout is on another branch than the record", () => {
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  git(dir, ["checkout", "-q", "-b", "feat/other"]);
  assert.equal(driftOf(rec, dir).verdict, "branch differs");
});

test("unknown: no time left, a folder that is not a repository, a record without a commit", () => {
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  assert.equal(driftOf(rec, dir, { deadline: Date.now() - 1000 }).verdict, "unknown");
  assert.equal(driftOf(rec, path.join(dir, "..")).verdict, "unknown");
  assert.equal(driftOf({ facts: { head: null, branch: "main" } }, dir).verdict, "unknown");
  assert.equal(driftOf(null, dir).verdict, "unknown");
  // a commit that is not here (a record from another clone) is unknown, never fresh
  assert.equal(driftOf({ facts: { head: "f".repeat(40), branch: "main", dirtyHash: "a".repeat(64) } }, dir).verdict, "unknown");
});

test("with every git call slow, the verdict still ends inside the deadline (unknown), never past it", { skip: process.platform === "win32" && "a git stand-in needs a POSIX shell" }, async () => {
  const { spawnSync } = await import("node:child_process");
  const dir = newRepo();
  const { rec } = draftFor(dir, newRoot().root);
  const bin = path.join(path.dirname(dir), "slow-git");
  fs.mkdirSync(bin);
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\nsleep 3\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const t = Date.now();
  const d = driftOf(rec, dir, { env, deadline: Date.now() + 700 });
  const ms = Date.now() - t;
  assert.equal(d.verdict, "unknown");
  assert.ok(ms < 700, `the verdict took ${ms} ms`);
});
