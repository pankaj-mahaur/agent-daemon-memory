// verify/fingerprint.mjs reads the temporary index in JS instead of asking `git ls-files` (one git process less per Stop, 50-80 ms on
// Windows). The reader must list what git lists, for index versions 2, 3 and 4, and give up (null) on what it doesn't know.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readIndexEntries, treeOf } from "../src/verify/fingerprint.mjs";
import { plainGitDir } from "../src/verify/git-safe.mjs";
import { prefetchSnapshot, snapshot, snapshotAsync } from "../src/packs/git-facts.mjs";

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
// The tree the old path makes: read-tree HEAD, add -A, write-tree on a fresh index.
function readTreeWay(dir) {
  const index = path.join(dir, ".git", "rt.index");
  const env = { GIT_INDEX_FILE: index };
  git(dir, ["read-tree", "HEAD"], env);
  git(dir, ["add", "-A", "--", ":/", ":(exclude,literal).flows-meta"], env);
  const t = git(dir, ["write-tree"], env).trim();
  fs.rmSync(index, { force: true });
  return t;
}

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

test("seeded from the repository's index: the same tree as read-tree HEAD, a missing or locked index falls back, the user's index is untouched", () => {
  const dir = repo();
  try {
    git(dir, ["add", "-A"]);
    commit(dir);
    fs.writeFileSync(path.join(dir, "a.js"), "changed");
    fs.writeFileSync(path.join(dir, "new.js"), "new");
    fs.rmSync(path.join(dir, "src", "b.js"));
    const own = fs.readFileSync(path.join(dir, ".git", "index"));
    const seeded = treeOf(dir);
    assert.match(seeded ?? "", /^[0-9a-f]{40}$/);
    assert.ok(fs.readFileSync(path.join(dir, ".git", "index")).equals(own), "the user's index is untouched");
    // A lock makes treeOf take the read-tree HEAD path: the same tree.
    fs.writeFileSync(path.join(dir, ".git", "index.lock"), "");
    assert.equal(treeOf(dir), seeded, "locked: read-tree HEAD, same tree");
    fs.rmSync(path.join(dir, ".git", "index.lock"));
    fs.rmSync(path.join(dir, ".git", "index"));
    assert.equal(treeOf(dir), seeded, "no index: read-tree HEAD, same tree");
    let hasLink = true;
    try {
      fs.lstatSync(path.join(dir, "link"));
    } catch {
      hasLink = false;
    }
    if (!hasLink) assert.equal(seeded, readTreeWay(dir), "with no link the plain git tree");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pinned difference: an ignored file removed with git rm --cached is out of the seeded fingerprint, in the read-tree one", () => {
  const dir = repo();
  try {
    fs.writeFileSync(path.join(dir, "secret.log"), "x");
    git(dir, ["add", "-A"]);
    commit(dir);
    fs.writeFileSync(path.join(dir, ".gitignore"), "*.log\n");
    git(dir, ["rm", "-q", "--cached", "secret.log"]);
    const seeded = treeOf(dir);
    const old = readTreeWay(dir);
    assert.notEqual(seeded, old);
    assert.doesNotMatch(git(dir, ["ls-tree", "-r", "--name-only", seeded]), /secret\.log/);
    assert.match(git(dir, ["ls-tree", "-r", "--name-only", old]), /secret\.log/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("plainGitDir answers a plain repository and leaves every odd case to git", () => {
  const dir = repo();
  try {
    const real = fs.realpathSync(dir);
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
    prefetchSnapshot(path.join(dir, "missing"), { remainingMs: 5000 });
    assert.equal(await snapshotAsync(path.join(dir, "missing"), { remainingMs: 5000 }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
