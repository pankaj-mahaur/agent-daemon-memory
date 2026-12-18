// PL3 follow-up: the gate's per-session record is bound to the repo's base (HEAD read from .git, no git process). A moved base starts the
// record over; plain commits on top, no git and an unreadable HEAD leave it alone.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
import { headBase, commitsOnlySince } from "../src/packs/plan/head-base.mjs";
const F = gateFixture("plan-gate-base-");
after(F.cleanup);

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const gitDirOf = (c) => path.join(c.cwd, ".git");
// A plain .git folder with a HEAD, a config and one branch (no objects: nothing here runs git).
function repo(c, { ref = "refs/heads/main", id = A, packed = false } = {}) {
  const gd = gitDirOf(c);
  fs.mkdirSync(path.join(gd, "refs", "heads"), { recursive: true });
  fs.writeFileSync(path.join(gd, "config"), "[core]\n\trepositoryformatversion = 0\n");
  setHead(c, { ref, id, packed });
}
function setHead(c, { ref = "refs/heads/main", id, packed = false }) {
  const gd = gitDirOf(c);
  fs.writeFileSync(path.join(gd, "HEAD"), ref ? `ref: ${ref}\n` : `${id}\n`);
  if (!ref) return;
  const loose = path.join(gd, ...ref.split("/"));
  fs.mkdirSync(path.dirname(loose), { recursive: true });
  fs.rmSync(loose, { force: true });
  if (packed) fs.writeFileSync(path.join(gd, "packed-refs"), `# pack-refs with: peeled fully-peeled sorted\n${id} ${ref}\n`);
  else fs.writeFileSync(loose, `${id}\n`);
}
const log = (c, rows) => {
  fs.mkdirSync(path.join(gitDirOf(c), "logs"), { recursive: true });
  const T = "Dev <d@x> 1700000000 +0000";
  fs.writeFileSync(path.join(gitDirOf(c), "logs", "HEAD"), rows.map(([o, n, m]) => `${o} ${n} ${T}\t${m}\n`).join(""));
};
const writes = async (c, files) => {
  for (const f of files) await G.planGuard(c.write(f));
};
const six = [1, 2, 3, 4, 5, 6].map((i) => `src/f${i}.mjs`);
const rec = (c) => G.readGate(c.root, c.session);

test("the same HEAD keeps the record: nudged once, the state stays", async () => {
  const c = F.fresh();
  repo(c);
  await writes(c, six);
  assert.equal(rec(c).nudged, true);
  assert.equal(rec(c).base, `${A} refs/heads/main`);
  const x = c.write("src/f7.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out, null, "no second nudge");
  assert.equal(rec(c).paths.length, 7);
});

test("a changed HEAD (a rebase onto a new base) resets the record, and the new work gets its own nudge", async () => {
  const c = F.fresh();
  repo(c);
  await writes(c, six);
  assert.equal(rec(c).nudged, true);
  setHead(c, { id: B });
  const x = c.write("src/g1.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out, null);
  const g = rec(c);
  assert.deepEqual([g.nudged, g.asked, g.blocked, g.countedAs, g.paths], [false, false, false, null, ["src/g1.mjs"]]);
  assert.equal(g.base, `${B} refs/heads/main`);
  const y = c.write("src/g2.mjs");
  for (const f of ["src/g2.mjs", "src/g3.mjs", "src/g4.mjs", "src/g5.mjs"]) await G.planGuard(c.write(f));
  const z = c.write("src/g6.mjs");
  await G.planGuard(z);
  assert.match(z.call.out.systemMessage, /6 files so far/);
  assert.ok(y);
});

test("a branch switch at the same commit resets; a ref in packed-refs is read too", async () => {
  const c = F.fresh();
  repo(c, { packed: true });
  await writes(c, six);
  assert.equal(rec(c).base, `${A} refs/heads/main`);
  setHead(c, { ref: "refs/heads/other", id: A, packed: true });
  await G.planGuard(c.write("src/h1.mjs"));
  assert.equal(rec(c).nudged, false);
  assert.equal(rec(c).base, `${A} refs/heads/other`);
});

test("plain commits on top do not move the base; a rebase or a merge in the reflog does", async () => {
  const c = F.fresh();
  repo(c);
  await writes(c, six);
  log(c, [[A, B, "commit: more"], [B, C, "commit (amend): more"]]);
  setHead(c, { id: C });
  await G.planGuard(c.write("src/f7.mjs"));
  assert.equal(rec(c).nudged, true, "commits only: kept");
  assert.equal(rec(c).base, `${C} refs/heads/main`, "the stored base follows");
  const D = "d".repeat(40);
  log(c, [[A, B, "commit: more"], [B, C, "commit (amend): more"], [C, D, "rebase (finish): refs/heads/main onto " + D]]);
  setHead(c, { id: D });
  await G.planGuard(c.write("src/f8.mjs"));
  assert.equal(rec(c).nudged, false, "a rebase: reset");
  assert.equal(commitsOnlySince(gitDirOf(c), C), false);
});

test("plan-only: the ask comes again on a new base", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  repo(c);
  await G.planGuard(c.write("src/a.mjs"));
  assert.equal(rec(c).asked, true);
  const again = c.write("src/b.mjs");
  await G.planGuard(again);
  assert.equal(again.call.out, null, "once per base");
  setHead(c, { id: B });
  const x = c.write("src/c.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out.hookSpecificOutput.permissionDecision, "ask");
});

test("no git: the record is kept and carries no base (today's behaviour)", async () => {
  const c = F.fresh();
  await writes(c, six);
  assert.equal(rec(c).nudged, true);
  assert.equal(rec(c).base, null);
  await G.planGuard(c.write("src/f7.mjs"));
  assert.equal(rec(c).paths.length, 7);
});

test("an unreadable HEAD, an unborn branch or a linked worktree keeps the record and the stored base", async () => {
  const c = F.fresh();
  repo(c);
  await writes(c, six);
  const was = rec(c).base;
  for (const bad of ["garbage\n", "ref: refs/heads/main/../../x\n", "ref: refs/heads/unborn\n", ""]) {
    fs.writeFileSync(path.join(gitDirOf(c), "HEAD"), bad);
    await G.planGuard(c.write("src/f7.mjs"));
    const g = rec(c);
    assert.equal(g.nudged, true, JSON.stringify(bad));
    assert.equal(g.base, was);
  }
  setHead(c, { id: B });
  fs.writeFileSync(path.join(gitDirOf(c), "commondir"), "../x\n");
  await G.planGuard(c.write("src/f7.mjs"));
  assert.equal(rec(c).nudged, true, "a linked worktree: asked of git, not read here");
  assert.equal(await headBase(c.cwd, { env: c.env }), null);
});

test("a detached HEAD binds to its commit id", async () => {
  const c = F.fresh();
  repo(c, { ref: null, id: A });
  const b = await headBase(c.cwd, { env: c.env });
  assert.deepEqual([b.key, b.ref], [A, null]);
  await writes(c, six);
  assert.equal(rec(c).base, A);
  fs.writeFileSync(path.join(gitDirOf(c), "HEAD"), `${B}\n`);
  await G.planGuard(c.write("src/f7.mjs"));
  assert.equal(rec(c).nudged, false);
});

test("bindBase is pure: no cur keeps, a first base is stored, a changed one resets", () => {
  const g = { paths: ["src/a.mjs"], nudged: true, drift: true, asked: true, blocked: true, lines: 9, countedAs: "count", base: null };
  const cur = { key: `${A} refs/heads/main`, ref: "refs/heads/main" };
  assert.deepEqual(G.bindBase(g, null), { gate: g, reset: false });
  assert.deepEqual(G.bindBase(g, cur), { gate: { ...g, base: cur.key }, reset: false });
  const bound = { ...g, base: cur.key };
  assert.equal(G.bindBase(bound, cur).gate, bound);
  const moved = G.bindBase(bound, { key: `${B} refs/heads/main`, ref: "refs/heads/main" });
  assert.equal(moved.reset, true);
  assert.deepEqual(moved.gate, { paths: [], nudged: false, drift: false, asked: false, blocked: false, lines: null, countedAs: null, base: `${B} refs/heads/main` });
  assert.equal(G.bindBase(bound, { key: `${B} refs/heads/main`, ref: "refs/heads/main" }, () => true).reset, false);
});
