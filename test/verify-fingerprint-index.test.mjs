// verify/fingerprint.mjs reads the temporary index in JS instead of asking `git ls-files` (one git process less per Stop, 50-80 ms on
// Windows). The reader must list what git lists, for index versions 2, 3 and 4, and give up (null) on what it doesn't know.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cancelStartedTrees, readIndexEntries, startTreeOf, takeStartedTree, treeOf } from "../src/verify/fingerprint.mjs";
import { verifyDir } from "../src/verify/state.mjs";
import { plainGitDir } from "../src/verify/git-safe.mjs";
import { cancelPrefetches, prefetchSnapshot, snapshot, snapshotAsync } from "../src/packs/git-facts.mjs";

const git = (dir, args, env = {}) => execFileSync("git", ["-c", "core.hooksPath=", ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } });
const lsFiles = (dir, index) =>
  git(dir, ["ls-files", "-s", "-z"], { GIT_INDEX_FILE: index })
    .split("\0")
    .filter(Boolean)
    .map((r) => /^(\d+) [0-9a-f]+ \d\t([\s\S]*)$/.exec(r))
    .map((m) => [m[1], m[2]]);

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-index-"));
  git(dir, ["init", "-q"]);
  fs.mkdirSync(path.join(dir, "src", "deep", "er"), { recursive: true });
  for (const f of ["a.js", "src/b.js", "src/deep/c.js", "src/deep/er/d e.js", "src/deep/er/dé.js", "zz-long-name-to-shift-the-padding.txt"]) fs.writeFileSync(path.join(dir, f), f);
  try {
    fs.symlinkSync("src/b.js", path.join(dir, "link"));
  } catch {
    // no symlinks here (Windows without the right): the rest still holds
  }
  return dir;
}

for (const version of [2, 3, 4]) {
  test(`index v${version}: the JS reader lists what git ls-files lists`, () => {
    const dir = repo();
    try {
      const index = path.join(dir, ".git", `t${version}.index`);
      const env = { GIT_INDEX_FILE: index };
      git(dir, ["add", "-A"], env);
      git(dir, ["update-index", "--index-version", String(version)], env);
      // v3 needs an extended flag on an entry to be written as v3: intent-to-add sets one.
      if (version === 3) {
        fs.writeFileSync(path.join(dir, "ita.js"), "x");
        git(dir, ["add", "-N", "ita.js"], env);
      }
      const got = readIndexEntries(index, 20);
      assert.ok(got, "the reader understood the file");
      assert.deepEqual(got, lsFiles(dir, index));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("the reader gives up on what it doesn't know: not an index, short, a split index", () => {
  const dir = repo();
  try {
    const bad = path.join(dir, "bad.index");
    fs.writeFileSync(bad, "not an index at all, just text");
    assert.equal(readIndexEntries(bad, 20), null);
    assert.equal(readIndexEntries(path.join(dir, "missing.index"), 20), null);
    const index = path.join(dir, ".git", "split.index");
    git(dir, ["-c", "core.splitIndex=true", "add", "-A"], { GIT_INDEX_FILE: index });
    git(dir, ["update-index", "--split-index"], { GIT_INDEX_FILE: index });
    assert.equal(readIndexEntries(index, 20), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("treeOf is the plain git tree with no symlink and moves when a linked target outside the index changes", () => {
  const dir = repo();
  try {
    git(dir, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "i"]);
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), "ad-index-plain-"));
    git(plain, ["init", "-q"]);
    fs.writeFileSync(path.join(plain, "x.js"), "x");
    git(plain, ["add", "-A"]);
    git(plain, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "i"]);
    assert.equal(treeOf(plain), git(plain, ["write-tree"]).trim(), "no link: the plain git tree");
    fs.rmSync(plain, { recursive: true, force: true });
    if (process.platform === "win32") return;
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ad-index-out-"));
    fs.writeFileSync(path.join(outside, "t.txt"), "one");
    fs.symlinkSync(path.join(outside, "t.txt"), path.join(dir, "out-link"));
    const t1 = treeOf(dir);
    fs.writeFileSync(path.join(outside, "t.txt"), "two");
    const t2 = treeOf(dir);
    assert.ok(t1 && t2 && t1 !== t2, "a change behind a link moves the fingerprint");
    fs.rmSync(outside, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const commit = (dir) => git(dir, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "c"]);
test("the reader gives up on a sparse index (sdir, folder entries)", () => {
  const dir = repo();
  try {
    git(dir, ["add", "-A"]);
    commit(dir);
    git(dir, ["sparse-checkout", "set", "--cone", "--sparse-index", "src/deep"]);
    assert.equal(readIndexEntries(path.join(dir, ".git", "index"), 20), null);
    // treeOf falls back to read-tree HEAD there and still answers
    assert.match(treeOf(dir) ?? "", /^[0-9a-f]{40}$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

for (const flag of ["--assume-unchanged", "--skip-worktree"]) {
  test(`${flag} on a file in the user's index cannot hide an edit from the fingerprint`, () => {
    const dir = repo();
    try {
      git(dir, ["add", "-A"]);
      commit(dir);
      git(dir, ["update-index", flag, "a.js"]);
      const before = treeOf(dir);
      fs.writeFileSync(path.join(dir, "a.js"), "edited behind the flag");
      const after = treeOf(dir);
      assert.match(before ?? "", /^[0-9a-f]{40}$/);
      assert.notEqual(after, before, "the edit moves the fingerprint");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("plainGitDir answers a plain repository and leaves every odd case to git", () => {
  const dir = repo();
  try {
    const real = fs.realpathSync.native(dir); // (native: a Windows 8.3 short name such as RUNNER~1 is expanded, as plainGitDir does)
    assert.deepEqual(plainGitDir(path.join(dir, "src", "deep")), { gitDir: path.join(real, ".git"), top: real });
    const cfg = path.join(dir, ".git", "config");
    const base = fs.readFileSync(cfg, "utf8");
    fs.writeFileSync(cfg, base + "[core]\n\tworktree = /elsewhere\n");
    assert.equal(plainGitDir(dir), null, "core.worktree");
    fs.writeFileSync(cfg, base.replace(/bare = false/, "bare = true"));
    assert.equal(plainGitDir(dir), null, "core.bare");
    fs.writeFileSync(cfg, base);
    if (process.platform !== "win32") assert.equal(plainGitDir(dir, { uid: process.getuid() + 1 }), null, "owned by another user");
    // A folder on the way that looks like a bare repository
    const bareish = path.join(dir, "src", "deep");
    fs.writeFileSync(path.join(bareish, "HEAD"), "ref: refs/heads/main\n");
    fs.mkdirSync(path.join(bareish, "objects"));
    assert.equal(plainGitDir(path.join(bareish, "er")), null, "bare-looking folder");
    assert.equal(plainGitDir(path.join(dir, ".git")), null, "inside .git");
    assert.equal(plainGitDir(path.join(dir, "missing")), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a prefetched status gives the same snapshot as a sync one; a failed prefetch falls back", async () => {
  const dir = repo();
  try {
    git(dir, ["add", "-A"]);
    commit(dir);
    fs.writeFileSync(path.join(dir, "a.js"), "changed");
    const sync = snapshot(dir, { remainingMs: 5000 });
    prefetchSnapshot(dir, { remainingMs: 5000 });
    assert.deepEqual(await snapshotAsync(dir, { remainingMs: 5000 }), sync);
    assert.equal(sync.branch, git(dir, ["branch", "--show-current"]).trim());
    assert.equal(sync.head, git(dir, ["rev-parse", "HEAD"]).trim());
    // A prefetch nobody takes is cancelled: its answer is gone and the next call asks git itself.
    prefetchSnapshot(dir, { remainingMs: 5000 });
    cancelPrefetches();
    assert.deepEqual(await snapshotAsync(dir, { remainingMs: 5000 }), sync);
    prefetchSnapshot(path.join(dir, "missing"), { remainingMs: 5000 });
    assert.equal(await snapshotAsync(path.join(dir, "missing"), { remainingMs: 5000 }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The Stop hook starts the fingerprint early (startTreeOf): the same git calls, only async. It must give treeOf's tree, keep the
// fresh-index guarantee (an edit behind assume-unchanged or skip-worktree still moves it) and leave nothing behind when cancelled.
const early = async (dir) => {
  startTreeOf(dir);
  return takeStartedTree(dir);
};

for (const flag of ["--assume-unchanged", "--skip-worktree"]) {
  test(`startTreeOf gives treeOf's tree, and ${flag} cannot hide an edit from it`, async () => {
    const dir = repo();
    try {
      git(dir, ["add", "-A"]);
      commit(dir);
      fs.writeFileSync(path.join(dir, "new.js"), "untracked");
      assert.equal(await early(dir), treeOf(dir));
      git(dir, ["update-index", flag, "a.js"]);
      const before = await early(dir);
      fs.writeFileSync(path.join(dir, "a.js"), "edited behind the flag");
      const after = await early(dir);
      assert.match(before ?? "", /^[0-9a-f]{40}$/);
      assert.notEqual(after, before, "the edit moves the fingerprint");
      assert.equal(after, treeOf(dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("startTreeOf: handed out once; a cancelled start leaves no temporary index", async () => {
  const dir = repo();
  try {
    startTreeOf(dir);
    const p = takeStartedTree(dir);
    assert.ok(p);
    assert.equal(takeStartedTree(dir), null, "once");
    await p;
    startTreeOf(dir);
    cancelStartedTrees();
    assert.equal(takeStartedTree(dir), null);
    await new Promise((r) => setTimeout(r, 300));
    const left = fs.readdirSync(verifyDir(dir)).filter((f) => f.startsWith("tree-"));
    assert.deepEqual(left, []);
    assert.equal(await early(path.join(dir, "no-such-folder")), null, "a failure is a null");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("startTreeOf and treeOf give the same tree with symlinks (one into an ignored folder) and an assume-unchanged file", async (t) => {
  const dir = repo();
  try {
    fs.writeFileSync(path.join(dir, ".gitignore"), "out/\n");
    fs.mkdirSync(path.join(dir, "out"));
    fs.writeFileSync(path.join(dir, "out", "x.js"), "one");
    try {
      fs.symlinkSync("out", path.join(dir, "lo"));
    } catch {
      t.skip("no symlinks here");
      return;
    }
    git(dir, ["add", "-A"]);
    commit(dir);
    git(dir, ["update-index", "--assume-unchanged", "a.js"]);
    fs.writeFileSync(path.join(dir, "a.js"), "edited behind the flag");
    const sync1 = treeOf(dir);
    assert.match(sync1 ?? "", /^[0-9a-f]{40}$/);
    assert.equal(await early(dir), sync1);
    fs.writeFileSync(path.join(dir, "out", "x.js"), "two"); // only the link's target moves
    const sync2 = treeOf(dir);
    assert.notEqual(sync2, sync1, "the linked target outside the index moves it");
    assert.equal(await early(dir), sync2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("startTreeOf: a verify folder that can't be resolved is a null, never an unhandled rejection", async () => {
  const dir = repo();
  const seen = [];
  const onRej = (e) => seen.push(e);
  process.on("unhandledRejection", onRej);
  try {
    const env = new Proxy({ ...process.env }, { get: (o, k) => (k === "AD_ROOT" ? (() => { throw new Error("boom"); })() : o[k]) });
    startTreeOf(dir, { env });
    assert.equal(await takeStartedTree(dir, env), null);
    startTreeOf(dir, { env });
    cancelStartedTrees(); // nobody awaits this one
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(seen, []);
  } finally {
    process.off("unhandledRejection", onRej);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("startTreeOf with a gate that says no: only read-tree runs, add -A never does (no loose object for a new file), null", async () => {
  const dir = repo();
  try {
    git(dir, ["add", "-A"]);
    commit(dir);
    const text = `fresh ${Date.now()}`;
    fs.writeFileSync(path.join(dir, "fresh.js"), text);
    const sha = execFileSync("git", ["hash-object", "--stdin"], { cwd: dir, input: text, encoding: "utf8" }).trim();
    startTreeOf(dir, { gate: Promise.resolve(false) });
    assert.equal(await takeStartedTree(dir), null);
    assert.equal(fs.existsSync(path.join(dir, ".git", "objects", sha.slice(0, 2), sha.slice(2))), false);
    assert.deepEqual(fs.readdirSync(verifyDir(dir)).filter((f) => f.startsWith("tree-")), []);
    startTreeOf(dir, { gate: Promise.resolve(true) });
    assert.equal(await takeStartedTree(dir), treeOf(dir), "a yes is the plain fingerprint");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
