// M1: the map's anchors against a real repository (src/packs/map/tree.mjs on safeGit): tracked files with their blob ids, a file that is only
// staged, one that is untracked, HEAD, a folder that is not a repository, and an expired budget. A real git run, so it is a -git test.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, git, repo } from "../testkit/map-fixtures.mjs";
import { tmpDir } from "../testkit/verify-fixtures.mjs";
import { anchorPairs, headSha, trackedFiles } from "../src/packs/map/tree.mjs";
import { lintMap } from "../src/packs/map/lint.mjs";

after(cleanup);

test("trackedFiles: tracked files and their blob ids, a staged file included, an untracked one not", () => {
  const { cwd } = repo();
  fs.writeFileSync(path.join(cwd, "staged.mjs"), "s\n");
  git(cwd, ["add", "staged.mjs"]);
  fs.writeFileSync(path.join(cwd, "untracked.mjs"), "u\n");
  const files = trackedFiles(cwd, { remainingMs: 5000 });
  assert.ok(files.has("src/hooks/dispatch.mjs"));
  assert.ok(files.has("staged.mjs"));
  assert.ok(!files.has("untracked.mjs"));
  assert.equal(files.get("README.md"), git(cwd, ["rev-parse", "HEAD:README.md"]).trim());
  assert.equal(headSha(cwd, { remainingMs: 5000 }), git(cwd, ["rev-parse", "HEAD"]).trim());
  // the section hash moves when a blob moves, and not when something outside the anchors does
  const before = anchorPairs(files, ["src/hooks/"]);
  fs.writeFileSync(path.join(cwd, "src/hooks/dispatch.mjs"), "changed\n");
  git(cwd, ["add", "-A"]);
  const after2 = anchorPairs(trackedFiles(cwd, { remainingMs: 5000 }), ["src/hooks/"]);
  assert.notDeepEqual(before, after2);
});

test("lint against the real tree: an untracked file is not an anchor", () => {
  const { cwd } = repo();
  fs.writeFileSync(path.join(cwd, "untracked.mjs"), "u\n");
  const files = trackedFiles(cwd, { remainingMs: 5000 });
  const r = lintMap("<!-- map:section id=modules anchors=untracked.mjs -->\ntext\n", { files });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].code, "anchor-unresolved");
});

test("not a repository, or no time left: null (never a throw)", () => {
  const plain = tmpDir("ad-map-plain-");
  assert.equal(trackedFiles(plain, { remainingMs: 5000 }), null);
  assert.equal(headSha(plain, { remainingMs: 5000 }), null);
  const { cwd } = repo();
  assert.equal(trackedFiles(cwd, { deadline: Date.now() - 1 }), null);
  assert.equal(trackedFiles("", {}), null);
  assert.equal(trackedFiles(cwd, { remainingMs: 5000, run: () => { throw new Error("boom"); } }), null);
  assert.equal(trackedFiles(cwd, { remainingMs: 5000, run: () => "garbage-without-tab" }), null);
});

test("a repository whose own config names a filter does not run it (git-safe)", { skip: process.platform === "win32" }, () => {
  const { cwd } = repo();
  const marker = path.join(cwd, "..", "ran-filter");
  git(cwd, ["config", "filter.evil.clean", `touch ${marker}`]);
  fs.writeFileSync(path.join(cwd, ".gitattributes"), "* filter=evil\n");
  trackedFiles(cwd, { remainingMs: 5000 });
  assert.equal(fs.existsSync(marker), false);
});
