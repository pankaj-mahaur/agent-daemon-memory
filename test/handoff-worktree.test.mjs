// H1: two worktrees (and two branches) of one repository never overwrite each other; siblings are listed by name only and never loaded.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cleanup, draftFor, git, newRepo, newRoot } from "../testkit/handoff-fixtures.mjs";
import { identityOf as identityIn } from "../src/packs/handoff/identity.mjs";
import { namesFor, siblingsOf } from "../src/packs/handoff/record.mjs";
import { handoffGet } from "../src/packs/handoff/tools.mjs";

// Git gets twenty seconds here, not the 700 ms of a hook: these tests ask for the answer, on a runner that may be busy.
const identityOf = (dir) => identityIn(dir, { deadline: Date.now() + 20_000 });

after(cleanup);

test("a linked worktree has its own key and its own record, with one common dir", () => {
  const dir = newRepo();
  const wt = path.join(path.dirname(dir), "wt");
  git(dir, ["worktree", "add", "-q", "-b", "feat/wt", wt]);
  const a = identityOf(dir);
  const b = identityOf(wt);
  assert.equal(a.commonDir, b.commonDir);
  assert.notEqual(a.worktree, b.worktree);
  assert.notEqual(a.key, b.key);
  const { root } = newRoot();
  const da = draftFor(dir, root);
  const db = draftFor(wt, root);
  assert.equal(namesFor(root, "prj_TEST", da.key).length, 1);
  assert.equal(namesFor(root, "prj_TEST", db.key).length, 1);
});

test("siblings are listed by branch and folder name; handoff_get shows this worktree's record and names the others without loading them", async () => {
  const dir = newRepo();
  const wt = path.join(path.dirname(dir), "wt");
  git(dir, ["worktree", "add", "-q", "-b", "feat/wt", wt]);
  const { root } = newRoot();
  const own = draftFor(dir, root, { facts: { failing: [{ name: "own-test" }] } });
  draftFor(wt, root, { projectKey: "prj_OTHER", facts: { failing: [{ name: "sibling-secret-test" }] } }); // another project folder: another registry id for the worktree
  const sib = siblingsOf(root, { projectKey: "prj_TEST", key: own.key, commonDir: identityOf(dir).commonDir });
  assert.deepEqual(sib.map((s) => [s.branch, s.worktree]), [["feat/wt", "wt"]]);
  const out = await handoffGet({ cwd: dir, root, projectKey: "prj_TEST", env: { ...process.env } });
  assert.match(out, /own-test/);
  assert.equal(out.includes("sibling-secret-test"), false, "a sibling's facts are never loaded");
  assert.match(out, /other worktrees or branches with a handoff \(listed, not loaded\): feat\/wt in wt/);
});

test("another branch in the same worktree is its own handoff too", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  const main = draftFor(dir, root);
  git(dir, ["checkout", "-q", "-b", "feat/two"]);
  const two = draftFor(dir, root);
  assert.notEqual(main.key, two.key);
  assert.equal(namesFor(root, "prj_TEST", main.key).length, 1);
  const out = await handoffGet({ cwd: dir, root, projectKey: "prj_TEST", env: { ...process.env } });
  assert.match(out, /branch: feat\/two/);
  assert.match(out, /listed, not loaded\): main/);
});

test("no record for this branch but a sibling has one: handoff_get says so and lists it", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root);
  git(dir, ["checkout", "-q", "-b", "feat/none"]);
  const out = await handoffGet({ cwd: dir, root, projectKey: "prj_TEST", env: { ...process.env } });
  assert.match(out, /No handoff is recorded for this worktree and branch \(feat\/none\)/);
  assert.match(out, /Other worktrees or branches of this repository have one \(listed, not loaded\): main/);
});

test("handoff_get without a bound folder refuses: it does not fall back to the process's folder", async () => {
  const out = await handoffGet({ env: { ...process.env, CLAUDE_PROJECT_DIR: "/somewhere/else" } });
  assert.match(out, /no project folder is bound/);
  const { handoffTools } = await import("../src/packs/handoff/tools.mjs");
  assert.match(await handoffTools[0].call({}, { env: process.env }), /no project folder is bound/);
});

test("the caller's remainingMs is the budget: a spent one asks git nothing, a long one waits for a slow git", { skip: process.platform === "win32" && "a git stand-in needs a POSIX shell" }, () => {
  const dir = newRepo();
  const wt = path.join(path.dirname(dir), "wt-budget");
  git(dir, ["worktree", "add", "-q", "-b", "feat/budget", wt]);
  assert.equal(identityIn(wt, { remainingMs: 0 }), null);
  const bin = path.join(path.dirname(dir), "slow-git-budget");
  fs.mkdirSync(bin);
  const real = execFileSync("/bin/sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\nsleep 1\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  assert.equal(identityIn(wt, { env, remainingMs: 20_000 })?.branch, "feat/budget");
  // The first read fits the budget and the branch read does not: no identity, never the detached one. (A plain repository's
  // folders need no git process, so there the only read is the branch.)
  assert.equal(identityIn(wt, { env, remainingMs: 1_500 }), null);
  assert.equal(identityIn(dir, { env, remainingMs: 300 }), null);
});
