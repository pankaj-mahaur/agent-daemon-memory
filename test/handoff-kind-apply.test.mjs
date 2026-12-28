// H1: applying an accepted `handoff` proposal (packs/handoff/review.mjs, behind the review token): the notes go into the latest draft of this
// worktree, sealed with the user's signer; undo takes them out again; no draft, no token, or the agent's shell refuses. A seam test (it needs
// the review token), so it runs in the matrix and in the user's own terminal.
import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, realToken, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { git } from "../testkit/verify-fixtures.mjs";
import { liveFacts } from "../testkit/handoff-fixtures.mjs";
import { applyProposal, undoProposal } from "../src/wrapup/apply.mjs";
import { addProposal, getProposal } from "../src/wrapup/store.mjs";
import { ensureSealKey } from "../src/security/user-seal.mjs";
import { HANDOFF_STORE, buildRecord, latestFor, projectKeyFor, repoKeyOf, saveRecord } from "../src/packs/handoff/record.mjs";
import { reviewVerified } from "../src/packs/handoff/review-check.mjs";
import { identityOf } from "../src/packs/handoff/identity.mjs";
import { hashOf } from "../src/packs/handoff/record.mjs";

const world = makeWorld({ prefix: "ad-handoff-apply-" });
after(async () => {
  (await import("../src/memory/episodic.mjs")).closeDb?.();
  world.cleanup();
});
const P = world.project;
const NOTES = { next_action: "wire the retry in billing/export.js", blockers: ["flaky fixture"], decisions: ["use the stream API"], dead_ends: [] };

beforeEach(async () => {
  await world.reset();
  fs.rmSync(path.join(P, ".git"), { recursive: true, force: true });
  fs.rmSync(path.join(world.root, "memory", HANDOFF_STORE), { recursive: true, force: true });
  git(P, ["init", "-q", "-b", "main"]);
  git(P, ["add", "-A"]);
  git(P, ["commit", "-q", "-m", "one"]);
  ensureSealKey(world.root);
});

async function draft(now = Date.now()) {
  const f = liveFacts(P);
  const key = repoKeyOf({ commonDir: f.commonDir, worktree: f.worktree, branch: f.branch });
  const projectKey = await projectKeyFor(P, { env: process.env });
  const { rec } = saveRecord(world.root, projectKey, key, buildRecord({ facts: f, now, session: "s1", host: "claude" }), { now });
  return { rec, key, projectKey };
}
const propose = async (notes = NOTES) => (await submitVia(world, [{ kind: "handoff", title: "where I stopped", why: "the session ends mid-change", confidence: 0.8, body: JSON.stringify(notes) }])).records[0];

/** A proposal an older version left waiting: it carries the place it was made (`bound`). */
const oldProposal = (bound) => addProposal(P, { kind: "handoff", title: "where I stopped", why: "the session ends mid-change", confidence: 0.8, evidence: [], body: JSON.stringify({ ...NOTES, bound }), key: null, session: null, brief_id: null, host: "claude", flagged: false, flags: [], redactions: { secrets: [], personal: 0 } });

test("accepting a handoff proposal adds sealed notes to the latest draft; undo removes them", async () => {
  const d = await draft();
  const p = await propose();
  assert.equal(p.kind, "handoff");
  const token = await realToken();
  const r = await applyProposal(P, p.id, { token });
  assert.equal(r.ok, true, r.why);
  const after1 = latestFor(world.root, d.projectKey, d.key);
  assert.deepEqual(after1.rec.notes, NOTES);
  assert.equal(reviewVerified(after1.rec, world.root), true);
  assert.equal(after1.rec.id, d.rec.id, "the facts are the draft's, written at draft time");
  assert.equal(after1.rec.capturedAt, d.rec.capturedAt);
  const u = await undoProposal(P, p.id, { token: await realToken() });
  assert.equal(u.ok, true, u.why);
  const back = latestFor(world.root, d.projectKey, d.key);
  assert.equal(back.ok, true);
  assert.equal(back.rec.notes, null);
  assert.equal(back.rec.review, null);
});

test("no draft yet: the apply refuses with a reason and writes nothing", async () => {
  const p = await propose();
  fs.rmSync(path.join(world.root, "memory", HANDOFF_STORE), { recursive: true, force: true }); // (building the brief drafted one: take it away)
  const r = await applyProposal(P, p.id, { token: await realToken() });
  assert.equal(r.ok, false);
  assert.match(r.why, /no handoff draft is recorded/);
  assert.equal(getProposal(P, p.id).status, "pending");
});

test("no review token: refused", async () => {
  await draft();
  const p = await propose();
  await assert.rejects(() => applyProposal(P, p.id, { token: {} }), /review token/);
});

test("legacy md bodies never reach a proposal; the old handoffs folder is never written", async () => {
  const r = await submitVia(world, [{ kind: "handoff", title: "old style", why: "x", confidence: 0.8, body: "state: halfway\nnext: finish it" }]);
  assert.equal(r.records.length, 0);
  assert.equal(fs.existsSync(path.join(P, ".agent-daemon", "handoffs")), false);
});

test("a proposal made on branch A is refused when accepted on branch B, and applies back on A", async () => {
  const d = await draft();
  const id = identityOf(P);
  const p = oldProposal({ branchHash: hashOf(id.branch), commonDirHash: hashOf(id.commonDir), mac: "0".repeat(64) });
  git(P, ["checkout", "-q", "-b", "feat/b"]);
  await draft(); // branch B has a draft of its own: the notes would have somewhere to go
  const token = await realToken();
  const r = await applyProposal(P, p.id, { token });
  assert.equal(r.ok, false);
  assert.match(r.why, /another branch/);
  assert.equal(getProposal(P, p.id).status, "pending");
  git(P, ["checkout", "-q", "main"]);
  const back = await applyProposal(P, p.id, { token });
  assert.equal(back.ok, true, back.why);
  assert.deepEqual(latestFor(world.root, d.projectKey, d.key).rec.notes, NOTES);
});

test("a proposal made on a detached HEAD (no branch) is refused on a branch, and one made on a branch is refused detached", async () => {
  await draft();
  const id = identityOf(P);
  const place = (branch) => ({ branchHash: hashOf(branch), commonDirHash: hashOf(id.commonDir) });
  assert.equal(hashOf(null), null, "a detached HEAD has no branch hash");
  const detached = oldProposal(place(null));
  const token = await realToken();
  const onBranch = await applyProposal(P, detached.id, { token });
  assert.equal(onBranch.ok, false);
  assert.match(onBranch.why, /another branch/);
  const onMain = oldProposal(place(id.branch));
  git(P, ["checkout", "-q", "--detach"]);
  await draft();
  const inDetached = await applyProposal(P, onMain.id, { token });
  assert.equal(inDetached.ok, false);
  assert.match(inDetached.why, /another branch/);
  const same = await applyProposal(P, detached.id, { token });
  assert.equal(same.ok, true, same.why);
});
