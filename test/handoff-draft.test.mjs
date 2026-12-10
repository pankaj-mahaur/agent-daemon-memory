// H2: the draft writer (packs/handoff/draft.mjs, capture.mjs): facts only, written when the tree or the verify result changed, skipped when not,
// the verify facts come from verify's own state, the switches, the SessionEnd stamp (files only) and pinning (cap of 3).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { cleanup, git, newRepo, newRoot as fresh } from "../testkit/handoff-fixtures.mjs";
import { setPinned, stampEnded, writeDraft } from "../src/packs/handoff/draft.mjs";
import { verifyFacts } from "../src/packs/handoff/capture.mjs";
import { HANDOFF_STORE, latestFor, listKey, namesFor } from "../src/packs/handoff/record.mjs";
import { identityOf } from "../src/packs/handoff/identity.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { setRunState } from "../src/verify/state.mjs";
import { writeEvidence } from "../src/verify/evidence.mjs";

// The test process's own home is a temp one, so verify's state (read by the draft) lives under it, not under an AD_ROOT override.
const HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "handoff-draft-home-")));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.AD_ROOT;
after(() => {
  cleanup();
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const P = "prj_DRAFT";
const newRoot = () => ({ ...fresh(), env: { ...process.env } });
const draft = (dir, root, env, o = {}) => writeDraft({ cwd: dir, session: "s-1", host: "claude", source: "stop", env, root, projectKey: P, deadline: Date.now() + 3000, ...o });

test("a draft holds facts and no model text: branch, files, no notes, no review", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  fs.writeFileSync(path.join(dir, "a.txt"), "edited\n");
  const r = await draft(dir, root, env);
  assert.equal(r.ok, true, r.why);
  assert.equal(r.rec.source, "stop");
  assert.equal(r.rec.notes, null);
  assert.equal(r.rec.review, null);
  assert.equal(r.rec.facts.branch, "main");
  assert.deepEqual(r.rec.facts.dirtyFiles, ["a.txt"]);
  assert.equal(r.rec.facts.fileCount, 1);
  assert.deepEqual(r.rec.resume, [{ host: "claude", cmd: "claude --resume s-1" }]);
  const id = identityOf(dir);
  assert.equal(latestFor(root, P, id.key).rec.id, r.rec.id);
});

test("an unchanged tree is not drafted again; a change is", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const a = await draft(dir, root, env);
  const b = await draft(dir, root, env);
  assert.equal(b.skipped, true);
  assert.equal(b.rec.id, a.rec.id);
  fs.writeFileSync(path.join(dir, "new.txt"), "x");
  const c = await draft(dir, root, env);
  assert.equal(c.skipped, undefined);
  assert.notEqual(c.rec.id, a.rec.id);
  assert.equal(namesFor(root, P, identityOf(dir).key).length, 2);
});

test("not a repository, or no time: nothing is written and nothing throws", async () => {
  const { root, env } = newRoot();
  const os = await import("node:os");
  assert.equal((await draft(os.tmpdir(), root, env)).ok, false);
  const dir = newRepo();
  const r = await draft(dir, root, env, { deadline: Date.now() - 10 });
  assert.equal(r.ok, false);
  assert.equal(fs.existsSync(path.join(root, "memory", HANDOFF_STORE)), false);
});

test("verify facts come from verify's own run state and evidence: a verdict, the recorded command, the failing count; none without a run", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  assert.deepEqual(await verifyFacts(dir, "s-1", env), { verify: null, failCount: 0 });
  const tree = "b".repeat(40);
  const results = [{ id: "unit-tests", stack: ".", status: "fail", exitCode: 1, durationMs: 10, counts: { passed: 5, failed: 2, skipped: 0, total: 7, runner: "node" }, commands: [["npm", "test"]] }];
  writeEvidence(dir, results, { env, now: Date.now(), budget: "agent", sessionId: "s-1" });
  setRunState(dir, "s-1", { verdict: "fail", tree, worktreeOf: null }, { env });
  const v = await verifyFacts(dir, "s-1", env);
  assert.equal(v.verify.verdict, "red");
  assert.equal(v.verify.treeHash, tree);
  assert.equal(v.failCount, 2);
  assert.match(v.verify.cmd, /npm/);
  const r = await draft(dir, root, env);
  assert.equal(r.rec.facts.verify.verdict, "red");
  assert.equal(r.rec.facts.failCount, 2);
  assert.deepEqual(r.rec.facts.failing, [], "verify keeps no test names, so none are invented");
});

test("a verify run after the draft makes the next draft (same tree, new result)", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const a = await draft(dir, root, env);
  setRunState(dir, "s-1", { verdict: "pass", tree: "c".repeat(40) }, { env });
  const b = await draft(dir, root, env);
  assert.notEqual(b.rec.id, a.rec.id);
  assert.equal(b.rec.facts.verify.verdict, "green");
});

test("handoff.draft=off stops the automatic draft only; a typed save still writes; packs.enabled=off stops both", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const off = { ...env, AD_HANDOFF_DRAFT: "off" };
  const a = await draft(dir, root, off);
  assert.equal(a.ok, false);
  assert.match(a.why, /handoff.draft is off/);
  const b = await draft(dir, root, off, { source: "typed", force: true });
  assert.equal(b.ok, true);
  // packs.enabled=off is a loosening (it removes the plan guard too): only the user's sealed setting can set it, the environment cannot.
  const ignored = await draft(dir, root, { ...env, AD_PACKS_ENABLED: "off" }, { source: "typed", force: true });
  assert.equal(ignored.ok, true, "the environment cannot loosen");
  const adHome = path.join(HOME, ".agent-daemon");
  writeSealedPackSettings(adHome, { "packs.enabled": "off" });
  try {
    const c = await draft(dir, root, env, { source: "typed", force: true });
    assert.equal(c.ok, false);
    assert.match(c.why, /packs.enabled=off/);
  } finally {
    fs.rmSync(path.join(adHome, "memory", "pack-settings.json"), { force: true });
    fs.rmSync(path.join(adHome, "hooks", "pack-settings-epoch.json"), { force: true });
  }
});

test("SessionEnd stamps endedAt on this session's draft from a pointer file, with no git; a missing pointer is a no-op", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const r = await draft(dir, root, env);
  assert.equal(r.rec.endedAt, null);
  assert.equal(stampEnded({ session: "s-1", env, root, now: 12345 }), true);
  const back = latestFor(root, P, identityOf(dir).key);
  assert.equal(back.ok, true, "the rewritten record still verifies");
  assert.equal(back.rec.endedAt, 12345);
  assert.equal(stampEnded({ session: "s-1", env, root }), false);
  assert.equal(stampEnded({ session: "other", env, root }), false);
  assert.equal(stampEnded({ session: null, env, root }), false);
});

test("pin keeps a record; at most 3 are pinned; unpin releases", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const pinOn = (b) => setPinned({ cwd: dir, pinned: true, env, root, projectKey: P });
  for (const b of ["b1", "b2", "b3", "b4"]) {
    git(dir, ["checkout", "-q", "-B", b]);
    await draft(dir, root, env);
  }
  const results = [];
  for (const b of ["b1", "b2", "b3", "b4"]) {
    git(dir, ["checkout", "-q", b]);
    const p = await pinOn(b);
    results.push(p.ok);
    if (!p.ok && b !== "b4") assert.fail(`${b}: ${p.why}`);
  }
  assert.deepEqual(results, [true, true, true, false], JSON.stringify(results));
  assert.match((await pinOn()).why, /at most 3/);
  git(dir, ["checkout", "-q", "b1"]);
  assert.equal((await setPinned({ cwd: dir, pinned: false, env, root, projectKey: P })).ok, true);
  git(dir, ["checkout", "-q", "b4"]);
  assert.equal((await pinOn()).ok, true);
  const rec = listKey(root, P, identityOf(dir).key)[0].rec;
  assert.equal(rec.pinned, true);
});

test("a pin moves with the latest draft and never gets stuck: pin, three more drafts, one pinned record, unpin clears it, a second unpin says nothing was pinned", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  await draft(dir, root, env);
  assert.equal((await setPinned({ cwd: dir, pinned: true, env, root, projectKey: P })).ok, true);
  for (const f of ["x1", "x2", "x3"]) {
    fs.writeFileSync(path.join(dir, f), f);
    assert.equal((await draft(dir, root, env)).ok, true);
  }
  const rows = listKey(root, P, identityOf(dir).key);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.rec.pinned), [true, false, false, false], "newest first: only the latest is pinned");
  // the cap counts the pins that can still be shown: three other branches pin fine next to this one only up to the cap of three in all
  const results = [];
  for (const b of ["c1", "c2", "c3"]) {
    git(dir, ["checkout", "-q", "-B", b]);
    await draft(dir, root, env);
    results.push((await setPinned({ cwd: dir, pinned: true, env, root, projectKey: P })).ok);
  }
  assert.deepEqual(results, [true, true, false], "main's pin counts once, however many drafts it has had");
  git(dir, ["checkout", "-q", "main"]);
  const u = await setPinned({ cwd: dir, pinned: false, env, root, projectKey: P });
  assert.equal(u.ok, true);
  assert.equal(u.cleared, 1);
  assert.equal(listKey(root, P, identityOf(dir).key).some((r) => r.rec.pinned), false, "no record of the key stays pinned");
  const again = await setPinned({ cwd: dir, pinned: false, env, root, projectKey: P });
  assert.equal(again.ok, false);
  assert.match(again.why, /nothing was pinned/);
});

test("unpin clears every pin of the key, including one left on an older record", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  const a = await draft(dir, root, env);
  fs.writeFileSync(path.join(dir, "n1"), "n");
  const b = await draft(dir, root, env);
  // an old pin left behind by an earlier version: write it by hand on the older record
  const { writeRecord } = await import("../src/packs/store.mjs");
  const old = { ...a.rec, pinned: true };
  delete old.mac;
  writeRecord(root, HANDOFF_STORE, P, `${identityOf(dir).key}-${a.rec.id}`, old);
  assert.equal(listKey(root, P, identityOf(dir).key).filter((r) => r.rec.pinned).length, 1);
  assert.equal(b.ok, true);
  assert.equal((await setPinned({ cwd: dir, pinned: false, env, root, projectKey: P })).cleared, 1);
  assert.equal(listKey(root, P, identityOf(dir).key).filter((r) => r.rec.pinned).length, 0);
});

test("verify facts: skipped when under 100 ms is left, and an oversize evidence file is not read", async () => {
  const dir = newRepo();
  const { env } = newRoot();
  const results = [{ id: "unit-tests", stack: ".", status: "fail", exitCode: 1, durationMs: 1, counts: { passed: 0, failed: 3, skipped: 0, total: 3, runner: "x" }, commands: [["npm", "test"]] }];
  writeEvidence(dir, results, { env, now: Date.now(), budget: "agent", sessionId: "s-cap" });
  setRunState(dir, "s-cap", { verdict: "fail", tree: "e".repeat(40) }, { env });
  assert.equal((await verifyFacts(dir, "s-cap", env, { deadline: Date.now() + 50 })).verify, null, "no time: skipped");
  assert.equal((await verifyFacts(dir, "s-cap", env, { deadline: Date.now() + 5000 })).failCount, 3);
  // the evidence file grows past the cap: it is skipped (the verdict still reads from the run state, the failing count is 0)
  const { evidenceDir } = await import("../src/verify/evidence.mjs");
  const ed = evidenceDir(dir, { env });
  for (const f of fs.readdirSync(ed)) fs.writeFileSync(path.join(ed, f), JSON.stringify({ session: "s-cap", results, pad: "x".repeat(300 * 1024) }));
  const big = await verifyFacts(dir, "s-cap", env, { deadline: Date.now() + 5000 });
  assert.equal(big.failCount, 0);
  assert.equal(big.verify.verdict, "red");
});

test("a draft dropped for a surviving secret is counted, for packs status", async () => {
  const { noteDropped, droppedDrafts } = await import("../src/packs/handoff/draft.mjs");
  const { root } = newRoot();
  assert.deepEqual(droppedDrafts(root), { count: 0, last: null });
  noteDropped(root, 1000);
  noteDropped(root, 2000);
  assert.deepEqual(droppedDrafts(root), { count: 2, last: 2000 });
  const { renderStatus } = await import("../src/packs/cli.mjs");
  const base = { enabled: true, switches: [{ key: "packs.enabled", value: "on", default: "on", source: "default", optOut: "packs off", what: "x" }], integrity: { status: "empty" }, surface: { claude: { note: "n" }, codex: { note: "n" } }, codexLimits: [] };
  assert.match(renderStatus({ ...base, handoffDropped: { count: 2, last: 2000 } }), /2 drafts were not stored because a secret survived/);
  assert.equal(/not stored because a secret/.test(renderStatus({ ...base, handoffDropped: { count: 0, last: null } })), false);
});

test("a draft write removes the records of a branch that is gone (cleanup lives here, not at session start)", async () => {
  const dir = newRepo();
  const { root, env } = newRoot();
  git(dir, ["checkout", "-q", "-b", "feat/old"]);
  await draft(dir, root, env);
  const oldKey = identityOf(dir).key;
  git(dir, ["checkout", "-q", "main"]);
  git(dir, ["branch", "-q", "-D", "feat/old"]);
  assert.equal(namesFor(root, P, oldKey).length, 1);
  await draft(dir, root, env, { deadline: Date.now() + 4000 });
  assert.equal(namesFor(root, P, oldKey).length, 0);
});
