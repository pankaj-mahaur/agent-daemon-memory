// Apply and undo stay inside the user's repository and are never half done (review of the port):
//   - a folder above a path that is a link (or resolves outside the tree) is never written or deleted through;
//   - a file that can't be written is listed as skipped, the rest go on, and the applied ref and the record
//     always exist for what was written, so undo works;
//   - undo compares a link's target, so a link the user re-pointed is left alone.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyRun, undoApply } from "../src/flows/apply.mjs";
import { gitRunner, GIT_READ_ONLY, GIT_APPLY_WRITES } from "../src/flows/git.mjs";

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-apply-safety-")));
process.on("exit", () => {
  try {
    for (const d of fs.readdirSync(tmp)) fs.chmodSync(path.join(tmp, d), 0o755);
  } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
});
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: path.join(tmp, "no-global"), GIT_CONFIG_SYSTEM: path.join(tmp, "no-system") };
const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const posix = process.platform !== "win32";
let n = 0;

/** A user repo T with `base` files, then the run's end commits made in a clone and fetched back. */
function scenario(baseFiles, runFiles, { runRemove = [] } = {}) {
  const dir = path.join(tmp, `s${++n}`);
  const T = path.join(dir, "T");
  const W = path.join(dir, "W");
  fs.mkdirSync(T, { recursive: true });
  g(T, "init", "-q", "-b", "main");
  for (const [f, body] of Object.entries(baseFiles)) {
    fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true });
    if (typeof body === "object") {
      const oid = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: T, env: ENV, input: body.link }).toString().trim();
      g(T, "update-index", "--add", "--cacheinfo", `120000,${oid},${f}`);
    } else {
      fs.writeFileSync(path.join(T, f), body);
      g(T, "add", f);
    }
  }
  g(T, "commit", "-q", "-m", "base");
  g(T, "checkout", "-q", "--", ".");
  const base = g(T, "rev-parse", "HEAD");
  g(dir, "clone", "-q", T, W);
  for (const f of runRemove) fs.rmSync(path.join(W, f), { recursive: true, force: true });
  for (const [f, body] of Object.entries(runFiles)) {
    fs.mkdirSync(path.dirname(path.join(W, f)), { recursive: true });
    if (typeof body === "object") fs.symlinkSync(body.link, path.join(W, f));
    else fs.writeFileSync(path.join(W, f), body);
  }
  g(W, "add", "-A");
  g(W, "commit", "-q", "-m", "run");
  g(T, "fetch", "-q", W, "HEAD:refs/heads/run-end");
  const endLast = g(T, "rev-parse", "run-end");
  const runDir = path.join(dir, "run");
  fs.mkdirSync(runDir, { recursive: true });
  const git = gitRunner(T, { env: ENV, allow: [...GIT_READ_ONLY, ...GIT_APPLY_WRITES] });
  return { T, dir, git, run: { runId: "r251209-aaaa", base, end0: base, endLast, runDir } };
}
const refOk = (T, ref) => g(T, "rev-parse", "-q", "--verify", ref);

test("a link above a path is never written through: nothing lands outside the repository", { skip: !posix }, () => {
  const out = path.join(tmp, "outside-1");
  fs.mkdirSync(out);
  const s = scenario({ "a.txt": "a\n", lnk: { link: out } }, { "lnk/x": "from the run\n", "a.txt": "a changed\n" }, { runRemove: ["lnk"] });
  assert.equal(fs.lstatSync(path.join(s.T, "lnk")).isSymbolicLink(), true, "the user's tree has the link");
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.deepEqual(fs.readdirSync(out), [], "nothing was written outside the repository");
  assert.ok(r.skipped.some((x) => x.path === "lnk/x" && x.why === "a link in your tree"), JSON.stringify(r.skipped));
  assert.deepEqual(r.written.map((w) => w.path), ["a.txt"], "the ordinary file still goes");
  assert.equal(fs.readFileSync(path.join(s.T, "a.txt"), "utf8"), "a changed\n");
  assert.ok(refOk(s.T, `refs/flows/${s.run.runId}/applied-1`), "the applied ref exists");
  assert.deepEqual(undoApply(s.git, s.run.runId, r).restored, ["a.txt"], "and undo works");
});

test("a deletion through a link is refused too", { skip: !posix }, () => {
  const out = path.join(tmp, "outside-2");
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, "x"), "precious\n");
  const s = scenario({ "a.txt": "a\n", "lnk2/x": "x\n" }, { "a.txt": "b\n" }, { runRemove: ["lnk2"] });
  // the user turned the tracked folder into a link to elsewhere
  fs.rmSync(path.join(s.T, "lnk2"), { recursive: true });
  fs.symlinkSync(out, path.join(s.T, "lnk2"));
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.equal(fs.readFileSync(path.join(out, "x"), "utf8"), "precious\n", "the file outside survives");
  assert.ok(r.skipped.some((x) => x.path === "lnk2/x"), JSON.stringify(r.skipped));
});

test("a folder that resolves outside the tree by a link in the middle of the path is refused", { skip: !posix }, () => {
  const out = path.join(tmp, "outside-3");
  fs.mkdirSync(path.join(out, "deep"), { recursive: true });
  const s = scenario({ "a.txt": "a\n", "d/keep": "k\n" }, { "d/sub/y": "y\n", "a.txt": "b\n" });
  fs.rmSync(path.join(s.T, "d"), { recursive: true });
  fs.symlinkSync(out, path.join(s.T, "d"));
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.deepEqual(fs.readdirSync(path.join(out, "deep")), []);
  assert.equal(fs.existsSync(path.join(out, "sub")), false);
  assert.ok(r.skipped.filter((x) => x.why === "a link in your tree").length >= 1, JSON.stringify(r.skipped));
});

test("a file that can't be written is skipped, the rest are written, and the record and applied ref exist so undo works", () => {
  // `blk` is a file in the user's tree, the run needs a folder there: the write throws mid-loop
  const s = scenario({ "a-first.txt": "1\n", "b.txt": "2\n", "z.txt": "3\n" }, { "a-first.txt": "1 run\n", "blk/x": "needs a folder\n", "b.txt": "2 run\n", "z.txt": "3 run\n" });
  fs.writeFileSync(path.join(s.T, "blk"), "the user's file\n");
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.ok(r.skipped.some((x) => x.path === "blk/x" && /^could not write/.test(x.why)), JSON.stringify(r.skipped));
  assert.deepEqual(r.written.map((w) => w.path).sort(), ["a-first.txt", "b.txt", "z.txt"], "every other file was written");
  assert.equal(fs.readFileSync(path.join(s.T, "z.txt"), "utf8"), "3 run\n");
  assert.equal(fs.readFileSync(path.join(s.T, "blk"), "utf8"), "the user's file\n", "the user's file is untouched");
  assert.ok(r.applied && refOk(s.T, `refs/flows/${s.run.runId}/applied-1`) === r.applied, "applied-1 exists");
  assert.ok(refOk(s.T, `refs/flows/${s.run.runId}/pre-apply-1`));
  assert.deepEqual(fs.readdirSync(s.T).filter((f) => f.startsWith(".flows-tmp-")), [], "no temp file is left");
  const u = undoApply(s.git, s.run.runId, r);
  assert.deepEqual(u.restored.sort(), ["a-first.txt", "b.txt", "z.txt"]);
  assert.equal(fs.readFileSync(path.join(s.T, "z.txt"), "utf8"), "3\n");
});

test("a read-only folder: that file is skipped with its reason, the others are written and undone", { skip: !posix || process.getuid?.() === 0 }, () => {
  const s = scenario({ "a.txt": "a\n", "ro/g.txt": "g\n", "z.txt": "z\n" }, { "a.txt": "a run\n", "ro/g.txt": "g run\n", "z.txt": "z run\n" });
  fs.chmodSync(path.join(s.T, "ro"), 0o555);
  try {
    const r = applyRun(s.git, s.run, { k: 1 });
    assert.ok(r.skipped.some((x) => x.path === "ro/g.txt" && /could not write \(EACCES\)/.test(x.why)), JSON.stringify(r.skipped));
    assert.deepEqual(r.written.map((w) => w.path).sort(), ["a.txt", "z.txt"]);
    assert.ok(refOk(s.T, `refs/flows/${s.run.runId}/applied-1`));
    assert.deepEqual(undoApply(s.git, s.run.runId, r).restored.sort(), ["a.txt", "z.txt"]);
  } finally {
    fs.chmodSync(path.join(s.T, "ro"), 0o755);
  }
});

test("undo leaves a link the user re-pointed since Apply, and restores one that is as Apply made it", { skip: !posix }, () => {
  const s = scenario({ "a.txt": "a\n" }, { "newlink": { link: "a.txt" }, "a.txt": "a run\n" });
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.equal(fs.readlinkSync(path.join(s.T, "newlink")), "a.txt", "Apply made the link");
  const w = r.written.find((x) => x.path === "newlink");
  assert.match(w.hash, /^link:[0-9a-f]{64}$/, "the record holds the link's target, not a bare link kind");
  // the user points it somewhere else
  fs.rmSync(path.join(s.T, "newlink"));
  fs.symlinkSync("elsewhere.txt", path.join(s.T, "newlink"));
  const u = undoApply(s.git, s.run.runId, r);
  assert.ok(u.left.includes("newlink"), JSON.stringify(u));
  assert.equal(fs.readlinkSync(path.join(s.T, "newlink")), "elsewhere.txt", "the user's link is untouched");
  assert.deepEqual(u.restored, ["a.txt"]);
  // a second scenario: untouched link goes away on undo
  const s2 = scenario({ "a.txt": "a\n" }, { "newlink": { link: "a.txt" } });
  const r2 = applyRun(s2.git, s2.run, { k: 1 });
  assert.deepEqual(undoApply(s2.git, s2.run.runId, r2).restored, ["newlink"]);
  assert.equal(fs.existsSync(path.join(s2.T, "newlink")), false);
});

test("if the applied snapshot itself can't be made, the files written still have a record and undo works", () => {
  const s = scenario({ "a.txt": "a\n", "b.txt": "b\n" }, { "a.txt": "a run\n", "b.txt": "b run\n" });
  const flaky = Object.assign((args, o) => {
    if (args[0] === "commit-tree" && args.includes("applied-1")) throw new Error("disk full");
    return s.git(args, o);
  }, { dir: s.git.dir });
  const r = applyRun(flaky, s.run, { k: 1 });
  assert.equal(r.applied, null);
  assert.ok(r.skipped.some((x) => x.path === "(snapshot)" && /undo still works/.test(x.why)), JSON.stringify(r.skipped));
  assert.deepEqual(r.written.map((w) => w.path).sort(), ["a.txt", "b.txt"]);
  assert.ok(refOk(s.T, `refs/flows/${s.run.runId}/pre-apply-1`));
  assert.deepEqual(undoApply(s.git, s.run.runId, r).restored.sort(), ["a.txt", "b.txt"]);
});
