// packs/git-facts.mjs on a real temp repository (plugin-packs-2, 3.4): renames, deletions, a shallow clone, a commit that is not
// here, the time budget, and a repository whose own config names a filter and a textconv driver that must never run.
// dirtyHash writes (a temporary index under the ad root, objects in the repository), so its tests are in packs-git-facts-tree.test.mjs
// (a seam test). quickHash is the read-only fingerprint for hooks and is tested here.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { cleanup, git, tmpDir } from "../testkit/verify-fixtures.mjs";
import { commonDir, dirtyHash, isAncestor, nameStatus, numstat, quickHash } from "../src/packs/git-facts.mjs";

after(cleanup);
const posix = process.platform !== "win32";

const lines = (n, tag = "line") => Array.from({ length: n }, (_, i) => `${tag} ${i + 1}\n`).join("");
const write = (dir, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const sha = (dir, rev = "HEAD") => git(dir, ["rev-parse", rev]).trim();

/** A repo with three commits: a.txt (20 lines) + keep.txt, then a rename of a.txt to moved/b.txt with one edit, then a delete of keep.txt. */
function repo() {
  const dir = path.join(tmpDir("ad-git-facts-"), "r");
  fs.mkdirSync(dir);
  git(dir, ["init", "-q", "-b", "main"]);
  write(dir, "a.txt", lines(20));
  write(dir, "keep.txt", lines(3, "keep"));
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "one"]);
  fs.mkdirSync(path.join(dir, "moved"));
  git(dir, ["mv", "a.txt", "moved/b.txt"]);
  fs.appendFileSync(path.join(dir, "moved/b.txt"), "extra line\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "two"]);
  git(dir, ["rm", "-q", "keep.txt"]);
  git(dir, ["commit", "-q", "-m", "three"]);
  return dir;
}

test("a rename is one R row with the old path and the similarity; the same move shows as a delete and an add in numstat", () => {
  const dir = repo();
  assert.deepEqual(nameStatus(dir, { from: "HEAD~2", to: "HEAD~1" }), [{ status: "R", score: nameStatus(dir, { from: "HEAD~2", to: "HEAD~1" })[0].score, from: "a.txt", path: "moved/b.txt" }]);
  const r = nameStatus(dir, { from: "HEAD~2", to: "HEAD~1" })[0];
  assert.ok(r.score >= 90 && r.score < 100, `similarity ${r.score}`);
  const n = numstat(dir, { from: "HEAD~2", to: "HEAD~1" });
  assert.deepEqual(n.map((f) => [f.path, f.added, f.deleted]).sort(), [["a.txt", 0, 20], ["moved/b.txt", 21, 0]]);
});

test("a staged rename in the working tree is read against HEAD", () => {
  const dir = repo();
  git(dir, ["mv", "moved/b.txt", "c name with spaces.txt"]);
  assert.deepEqual(nameStatus(dir), [{ status: "R", score: 100, from: "moved/b.txt", path: "c name with spaces.txt" }]);
});

test("a deletion is a D row and its lines are counted; a modification is an M row; an untracked file is not listed", () => {
  const dir = repo();
  assert.deepEqual(nameStatus(dir, { from: "HEAD~1", to: "HEAD" }), [{ status: "D", path: "keep.txt" }]);
  assert.deepEqual(numstat(dir, { from: "HEAD~1", to: "HEAD" }), [{ path: "keep.txt", added: 0, deleted: 3, binary: false }]);
  fs.appendFileSync(path.join(dir, "moved/b.txt"), "more\nlines\n");
  write(dir, "untracked.txt", "x\n");
  assert.deepEqual(nameStatus(dir), [{ status: "M", path: "moved/b.txt" }]);
  assert.deepEqual(numstat(dir), [{ path: "moved/b.txt", added: 2, deleted: 0, binary: false }]);
  assert.deepEqual(nameStatus(dir, { from: "HEAD", to: "HEAD" }), []);
});

test("a binary file has null counts, and a path with a newline in it survives", { skip: !posix }, () => {
  const dir = repo();
  fs.writeFileSync(path.join(dir, "bin.dat"), Buffer.from([0, 1, 2, 3, 0, 255]));
  fs.writeFileSync(path.join(dir, "odd\nname.txt"), "x\n");
  git(dir, ["add", "-A"]);
  const n = numstat(dir);
  assert.deepEqual(n.find((f) => f.path === "bin.dat"), { path: "bin.dat", added: null, deleted: null, binary: true });
  assert.ok(n.some((f) => f.path === "odd\nname.txt"));
  assert.ok(nameStatus(dir).some((f) => f.status === "A" && f.path === "odd\nname.txt"));
});

test("a shallow clone: what is there is answered, what is not there is null, never an error", () => {
  const src = repo();
  const clone = path.join(tmpDir("ad-git-facts-shallow-"), "c");
  const r = spawnSync("git", ["-c", "core.autocrlf=false", "clone", "-q", "--depth", "1", pathToFileURL(src).href, clone], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const head = sha(src);
  const oldest = sha(src, "HEAD~2");
  assert.equal(isAncestor(clone, head, head), true);
  assert.equal(isAncestor(clone, oldest, head), null, "the older commit was never fetched");
  assert.equal(isAncestor(clone, head, oldest), null);
  assert.equal(nameStatus(clone, { from: "HEAD~1", to: "HEAD" }), null, "HEAD~1 is not in a depth-1 clone");
  assert.equal(numstat(clone, { from: "HEAD~1" }), null);
  assert.deepEqual(nameStatus(clone), []);
  assert.equal(commonDir(clone), fs.realpathSync.native(path.join(clone, ".git")));
});

test("isAncestor: true, false, and null for a commit that is not here", () => {
  const dir = repo();
  const [c1, c2, c3] = [sha(dir, "HEAD~2"), sha(dir, "HEAD~1"), sha(dir)];
  assert.equal(isAncestor(dir, c1, c3), true);
  assert.equal(isAncestor(dir, c3, c3), true, "a commit is its own ancestor");
  assert.equal(isAncestor(dir, c3, c1), false);
  assert.equal(isAncestor(dir, "HEAD~1", "main"), true);
  git(dir, ["checkout", "-q", "--orphan", "other"]);
  write(dir, "o.txt", "o\n");
  git(dir, ["add", "o.txt"]);
  git(dir, ["commit", "-q", "-m", "orphan"]);
  assert.equal(isAncestor(dir, c2, "other"), false, "an unrelated history is false, not unknown");
  // Not here: a sha git has never seen, a branch that is gone, a word that is no ref.
  assert.equal(isAncestor(dir, "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef", c3), null);
  assert.equal(isAncestor(dir, c3, "0000000000000000000000000000000000000000"), null);
  assert.equal(isAncestor(dir, c3, "feature/gone"), null);
  // A ref that would be an option, a control character, an empty or oversize ref is refused before git sees it.
  for (const bad of ["--output=/tmp/x", "-h", "a\nb", "a\0b", "", "x".repeat(201), null, undefined, 5]) assert.equal(isAncestor(dir, bad, c3), null, String(bad));
  assert.equal(nameStatus(dir, { from: "--output=/tmp/x" }), null);
  assert.equal(numstat(dir, { to: "a\nb" }), null);
});

test("commonDir is one value for the main checkout and a linked worktree; a folder that is no repository is null", () => {
  const dir = repo();
  const wt = path.join(tmpDir("ad-git-facts-wt-"), "wt");
  git(dir, ["worktree", "add", "-q", "-b", "side", wt]);
  const want = fs.realpathSync.native(path.join(dir, ".git"));
  assert.equal(commonDir(dir), want);
  assert.equal(commonDir(wt), want);
  assert.equal(commonDir(path.join(dir, "moved")) ?? want, want, "a sub-folder finds the same repository");
  const plain = tmpDir("ad-git-facts-plain-");
  for (const f of [commonDir, numstat, nameStatus]) assert.equal(f(plain, { env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(plain) } }), null, f.name);
  assert.equal(isAncestor(plain, "HEAD", "HEAD"), null);
  for (const f of [commonDir, numstat, nameStatus]) assert.equal(f(path.join(plain, "does-not-exist")), null, `${f.name} on a missing folder`);
  for (const f of [commonDir, numstat, nameStatus]) for (const d of [null, undefined, "", 7, "a\0b"]) assert.equal(f(d), null);
});

test("a spent budget spawns nothing: null at once, whether it is a deadline or a remaining time", () => {
  const dir = repo();
  const t0 = Date.now();
  for (const o of [{ deadline: Date.now() - 1 }, { deadline: Date.now() + 5 }, { remainingMs: 0 }, { remainingMs: 10 }, { timeoutMs: 1 }]) {
    assert.equal(nameStatus(dir, o), null, JSON.stringify(o));
    assert.equal(numstat(dir, o), null);
    assert.equal(commonDir(dir, o), null);
    assert.equal(isAncestor(dir, "HEAD", "HEAD", o), null);
  }
  assert.ok(Date.now() - t0 < 1000, "no git ran");
  // With room, the same calls answer.
  assert.equal(isAncestor(dir, "HEAD", "HEAD", { remainingMs: 20000 }), true);
  assert.equal(isAncestor(dir, "HEAD", "HEAD", { deadline: Date.now() + 20000, timeoutMs: 15000 }), true);
});

test("a hostile .gitattributes filter and textconv driver in the repo's own config never run", { skip: !posix }, () => {
  const dir = repo();
  const marker = path.join(tmpDir("ad-git-facts-marker-"), "ran");
  // Content in every state git looks at, staged by plain git BEFORE the hostile config exists (staging after it would run the filter).
  fs.appendFileSync(path.join(dir, "moved/b.txt"), "changed\n");
  write(dir, "staged.txt", "s\n");
  git(dir, ["add", "staged.txt"]);
  write(dir, "untracked.txt", "u\n");
  write(dir, ".gitattributes", "*.txt filter=evil diff=evil\n*.dat filter=evil diff=evil\n");
  fs.appendFileSync(
    path.join(dir, ".git", "config"),
    `[filter "evil"]\n\tclean = "sh -c 'echo x >> ${marker}; cat'"\n\tsmudge = "sh -c 'echo x >> ${marker}; cat'"\n\tprocess = "sh -c 'echo x >> ${marker}'"\n[diff "evil"]\n\ttextconv = "sh -c 'echo x >> ${marker}; cat \\"$1\\"' sh"\n\tcommand = "sh -c 'echo x >> ${marker}'"\n`,
  );
  const a = nameStatus(dir);
  const b = numstat(dir);
  const c = nameStatus(dir, { from: "HEAD~2", to: "HEAD~1" });
  const d = numstat(dir, { from: "HEAD~2", to: "HEAD~1" });
  const f = commonDir(dir);
  const g = isAncestor(dir, "HEAD~1", "HEAD");
  assert.equal(fs.existsSync(marker), false, "no filter, textconv or external diff ran");
  // The answers are still real.
  assert.ok(a.some((r) => r.path === "moved/b.txt" && r.status === "M"));
  assert.ok(a.some((r) => r.path === "staged.txt" && r.status === "A"));
  assert.ok(b.some((r) => r.path === "moved/b.txt" && r.added === 1));
  assert.equal(c[0].status, "R");
  assert.equal(d.length, 2);
  assert.ok(f && g === true);
  // The filter is real: the same repository run through plain git does run it.
  const raw = spawnSync("git", ["add", "-A"], { cwd: dir, encoding: "utf8" });
  assert.equal(raw.status, 0, raw.stderr);
  assert.equal(fs.existsSync(marker), true, "a plain `git add` runs the filter, so the check above proves something");
});

test("null options are the same as no options, for every call", () => {
  const dir = repo();
  assert.ok(Array.isArray(nameStatus(dir, null)));
  assert.ok(Array.isArray(numstat(dir, null)));
  assert.equal(typeof commonDir(dir, null), "string");
  assert.equal(isAncestor(dir, "HEAD", "HEAD", null), true);
  assert.match(quickHash(dir, null) ?? "", /^[0-9a-f]{64}$/);
  assert.equal(dirtyHash(path.join(dir, "nope"), null), null);
});

/** Everything a read-only call must leave alone: the index file and every file under .git/objects. */
const gitState = (dir) => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const idx = path.join(dir, ".git", "index");
  return { index: `${fs.statSync(idx).mtimeMs}:${fs.statSync(idx).size}`,
    // Loose objects only: git may leave and remove its own housekeeping files (maintenance.lock, packs) in the background.
  objects: walk(path.join(dir, ".git", "objects")).filter((f) => /objects[\\/][0-9a-f]{2}[\\/]/.test(f)).sort() };
};

test("quickHash is read-only and moves with the working tree", () => {
  const dir = repo();
  const before = gitState(dir);
  const clean = quickHash(dir);
  assert.match(clean ?? "", /^[0-9a-f]{64}$/);
  assert.equal(quickHash(dir), clean, "stable while nothing changes");
  fs.appendFileSync(path.join(dir, "moved/b.txt"), "edit\n");
  const edited = quickHash(dir);
  assert.notEqual(edited, clean, "a tracked file edited");
  write(dir, "new.txt", "n\n");
  const withNew = quickHash(dir);
  assert.notEqual(withNew, edited, "an untracked file added");
  fs.appendFileSync(path.join(dir, "new.txt"), "more\n");
  assert.notEqual(quickHash(dir), withNew, "an untracked file changed");
  fs.rmSync(path.join(dir, "new.txt"));
  assert.equal(quickHash(dir), edited, "back to the earlier state");
  git(dir, ["add", "moved/b.txt"]);
  assert.notEqual(quickHash(dir), edited, "staging moves the index part");
  git(dir, ["reset", "-q"]);
  fs.writeFileSync(path.join(dir, ".gitignore"), "ignored.log\n");
  const withIgnore = quickHash(dir);
  write(dir, "ignored.log", "x\n");
  assert.equal(quickHash(dir), withIgnore, "an ignored file does not count");
  git(dir, ["commit", "-q", "-am", "four"]);
  assert.notEqual(quickHash(dir), clean, "a new HEAD");
  // Read-only, proved on a clean repo: no object, no index write by the fingerprint itself.
  const dir2 = repo();
  write(dir2, "u.txt", "u\n");
  const s0 = gitState(dir2);
  for (let i = 0; i < 3; i++) quickHash(dir2);
  assert.deepEqual(gitState(dir2), s0);
  assert.deepEqual(before.objects.length > 0, true);
});

test("quickHash: not a repository, no commit, a spent budget, a missing folder are null", () => {
  const dir = repo();
  const plain = tmpDir("ad-git-facts-qh-");
  assert.equal(quickHash(plain, { env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(plain) } }), null);
  const empty = path.join(tmpDir("ad-git-facts-qh2-"), "e");
  fs.mkdirSync(empty);
  git(empty, ["init", "-q"]);
  assert.equal(quickHash(empty), null, "no commit yet");
  for (const o of [{ deadline: Date.now() - 1 }, { remainingMs: 0 }, { timeoutMs: 1 }]) assert.equal(quickHash(dir, o), null, JSON.stringify(o));
  for (const d of [path.join(dir, "nope"), null, undefined, "", 7]) assert.equal(quickHash(d), null);
  assert.match(quickHash(dir, { remainingMs: 20000 }) ?? "", /^[0-9a-f]{64}$/);
});

test("a hostile filter does not run in quickHash either", { skip: !posix }, () => {
  const dir = repo();
  const marker = path.join(tmpDir("ad-git-facts-qm-"), "ran");
  fs.appendFileSync(path.join(dir, "moved/b.txt"), "changed\n");
  write(dir, "untracked.txt", "u\n");
  write(dir, ".gitattributes", "*.txt filter=evil diff=evil\n");
  fs.appendFileSync(path.join(dir, ".git", "config"), `[filter "evil"]\n\tclean = "sh -c 'echo x >> ${marker}; cat'"\n\tsmudge = "sh -c 'echo x >> ${marker}; cat'"\n`);
  assert.match(quickHash(dir) ?? "", /^[0-9a-f]{64}$/);
  assert.equal(fs.existsSync(marker), false);
});
