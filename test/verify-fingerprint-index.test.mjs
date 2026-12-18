// verify/fingerprint.mjs reads the temporary index in JS instead of asking `git ls-files` (one git process less per Stop, 50-80 ms on
// Windows). The reader must list what git lists, for index versions 2, 3 and 4, and give up (null) on what it doesn't know.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readIndexEntries, treeOf } from "../src/verify/fingerprint.mjs";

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
