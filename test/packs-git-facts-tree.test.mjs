// packs/git-facts.mjs dirtyHash (plugin-packs-2, 3.4): the working-tree fingerprint verify records, through verify's own treeOf.
// It writes a temporary index under the ad root, so this is a seam test (AD_ROOT in a temp home): run it in your own terminal;
// an agent's shell skips it. The rest of git-facts is in packs-git-facts.test.mjs.
import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { cleanup, git, tempHomeEnv, tmpDir } from "../testkit/verify-fixtures.mjs";
import { dirtyHash } from "../src/packs/git-facts.mjs";
import { treeOf } from "../src/verify/fingerprint.mjs";

after(cleanup);
const posix = process.platform !== "win32";
const sha = (dir, rev = "HEAD") => git(dir, ["rev-parse", rev]).trim();
const write = (dir, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};

function repo() {
  const dir = path.join(tmpDir("ad-git-tree-"), "r");
  fs.mkdirSync(dir);
  git(dir, ["init", "-q", "-b", "main"]);
  write(dir, "a.txt", "one\ntwo\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "one"]);
  return dir;
}

test("dirtyHash is verify's tree fingerprint: it moves with the content of a file, and a clean tree is HEAD's tree", () => {
  const dir = repo();
  const { env } = tempHomeEnv();
  const clean = dirtyHash(dir, { env });
  assert.match(clean ?? "", /^[0-9a-f]{40}$/);
  assert.equal(clean, sha(dir, "HEAD^{tree}"));
  assert.equal(clean, treeOf(dir, { env }), "the same value verify stores as its tree hash");
  fs.appendFileSync(path.join(dir, "a.txt"), "edit one\n");
  const one = dirtyHash(dir, { env });
  assert.notEqual(one, clean);
  fs.appendFileSync(path.join(dir, "a.txt"), "edit two\n");
  assert.notEqual(dirtyHash(dir, { env }), one, "the same file, different content");
  write(dir, "new.txt", "n\n");
  const withNew = dirtyHash(dir, { env });
  fs.rmSync(path.join(dir, "new.txt"));
  assert.notEqual(dirtyHash(dir, { env }), withNew, "an untracked file counts");
  assert.equal(git(dir, ["status", "--porcelain"]).trim(), "M a.txt", "the user's own index and files are untouched");
});

test("dirtyHash: a shallow clone answers, a spent budget and a missing folder are null", () => {
  const dir = repo();
  const { env } = tempHomeEnv();
  const clone = path.join(tmpDir("ad-git-tree-shallow-"), "c");
  assert.equal(spawnSync("git", ["-c", "core.autocrlf=false", "clone", "-q", "--depth", "1", pathToFileURL(dir).href, clone], { encoding: "utf8" }).status, 0);
  assert.match(dirtyHash(clone, { env }) ?? "", /^[0-9a-f]{40}$/);
  for (const o of [{ deadline: Date.now() - 1 }, { deadline: Date.now() + 5 }, { remainingMs: 0 }, { timeoutMs: 1 }]) assert.equal(dirtyHash(dir, { ...o, env }), null, JSON.stringify(o));
  assert.equal(dirtyHash(path.join(dir, "nope"), { env }), null);
  const plain = tmpDir("ad-git-tree-plain-");
  assert.equal(dirtyHash(plain, { env: { ...env, GIT_CEILING_DIRECTORIES: path.dirname(plain) } }), null);
  assert.match(dirtyHash(dir, { env, remainingMs: 20000 }) ?? "", /^[0-9a-f]{40}$/);
});

test("a hostile clean filter in the repo's own config does not run in dirtyHash, though a plain `git add` runs it", { skip: !posix }, () => {
  const dir = repo();
  const { env } = tempHomeEnv();
  const marker = path.join(tmpDir("ad-git-tree-marker-"), "ran");
  write(dir, ".gitattributes", "*.txt filter=evil diff=evil\n");
  fs.appendFileSync(path.join(dir, ".git", "config"), `[filter "evil"]\n\tclean = "sh -c 'echo x >> ${marker}; cat'"\n\tsmudge = "sh -c 'echo x >> ${marker}; cat'"\n[diff "evil"]\n\ttextconv = "sh -c 'echo x >> ${marker}; cat \\"$1\\"' sh"\n`);
  fs.appendFileSync(path.join(dir, "a.txt"), "changed\n");
  write(dir, "untracked.txt", "u\n");
  assert.match(dirtyHash(dir, { env }) ?? "", /^[0-9a-f]{40}$/);
  assert.equal(fs.existsSync(marker), false, "no filter ran");
  assert.equal(spawnSync("git", ["add", "-A"], { cwd: dir, encoding: "utf8" }).status, 0);
  assert.equal(fs.existsSync(marker), true, "a plain `git add` runs the filter, so the check above proves something");
});

test("dirtyHash writes (objects into the repository), which is why hooks use quickHash instead", () => {
  const dir = repo();
  const { env } = tempHomeEnv();
  const count = () => Number(/count: (\d+)/.exec(git(dir, ["count-objects", "-v"]))[1]);
  fs.appendFileSync(path.join(dir, "a.txt"), "a new line that was never stored\n");
  const before = count();
  assert.match(dirtyHash(dir, { env }) ?? "", /^[0-9a-f]{40}$/);
  assert.ok(count() > before, "the changed file is now a loose object");
});
