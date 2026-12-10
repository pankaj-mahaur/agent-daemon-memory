// The record signature binds a proposal to its project, this ad root and its status; a record from before that
// (version 1) verifies only under the old scheme and needs a fresh review, never an apply (item 8 of the audit).

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, realToken, hoBody, seedHandoffDraft } from "../testkit/wrapup-fixtures.mjs";
import { addProposal, getProposal, proposalScope, updateProposal } from "../src/wrapup/store.mjs";
import { isLegacyRecord, signJson, signRecordLegacy, verifyJson, verifyRecord } from "../src/wrapup/sign.mjs";
import { applyProposal, rereviewProposal } from "../src/wrapup/apply.mjs";
import { runWrapupReview } from "../src/wrapup/review.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-wrapup-sign-" });
after(async () => {
  (await import("../src/memory/episodic.mjs")).closeDb?.();
  world.cleanup();
});
const P = world.project;
const base = { kind: "handoff", title: "h", body: "state of the work", why: "", evidence: [], flagged: false, flags: [], session: "s" };
beforeEach(() => world.reset());

const fileOf = (id) => path.join(wrapupDir(P), "proposals", `${id}.json`);
const rewrite = (id, patch) => fs.writeFileSync(fileOf(id), JSON.stringify({ ...JSON.parse(fs.readFileSync(fileOf(id), "utf8")), ...patch }));
/** A record as the last version stored it: no scheme, project, root or status in the signature. */
const legacyRecord = (over = {}) => {
  const rec = addProposal(P, { ...base, ...over });
  const old = { ...rec };
  delete old.sv;
  old.sig = signRecordLegacy(old);
  fs.writeFileSync(fileOf(rec.id), JSON.stringify(old));
  return old;
};

test("a new record verifies for its own project only", () => {
  const rec = addProposal(P, base);
  assert.equal(rec.sv, 2);
  assert.equal(verifyRecord(rec, proposalScope(P)), true);
  assert.equal(verifyRecord(rec, "another-project-folder"), false, "moved to another project");
  assert.equal(verifyRecord(rec), false);
});

test("the signature covers this ad root's own id", () => {
  const rec = addProposal(P, base);
  const idFile = path.join(world.root, "memory", "wrapup.rootid");
  assert.ok(fs.existsSync(idFile));
  const was = fs.readFileSync(idFile, "utf8");
  fs.writeFileSync(idFile, "f".repeat(32));
  try {
    assert.equal(verifyRecord(rec, proposalScope(P)), false);
  } finally {
    fs.writeFileSync(idFile, was);
  }
  assert.equal(verifyRecord(rec, proposalScope(P)), true);
});

test("a status turned back to pending on disk is refused; a status change made by the store verifies", async () => {
  const rec = addProposal(P, base);
  const token = await realToken();
  updateProposal(P, rec.id, { status: "rejected" });
  assert.equal(verifyRecord(getProposal(P, rec.id), proposalScope(P)), true, "the store signs its own transitions");
  rewrite(rec.id, { status: "pending" });
  assert.equal(verifyRecord(getProposal(P, rec.id), proposalScope(P)), false);
  const r = await applyProposal(P, rec.id, { token });
  assert.equal(r.ok, false);
  assert.match(r.why, /signature|install/);
});

test("signatures are lowercase hex only", () => {
  const rec = addProposal(P, base);
  assert.equal(verifyRecord({ ...rec, sig: rec.sig.toUpperCase() }, proposalScope(P)), false);
  const sig = signJson({ a: 1 });
  assert.equal(verifyJson({ a: 1 }, sig), true);
  assert.equal(verifyJson({ a: 1 }, sig.toUpperCase()), false);
});

test("a record from before version 2 verifies under the old scheme only, and is never applied as it is", async () => {
  const old = legacyRecord();
  assert.equal(isLegacyRecord(old), true);
  assert.equal(verifyRecord(old, proposalScope(P)), false);
  const token = await realToken();
  const r = await applyProposal(P, old.id, { token });
  assert.equal(r.ok, false);
  assert.equal(r.legacy, true);
  assert.match(r.why, /fresh review/);
  // a legacy record whose content was touched is no legacy record
  rewrite(old.id, { body: "TAMPERED" });
  assert.equal(isLegacyRecord(getProposal(P, old.id)), false);
  assert.match((await applyProposal(P, old.id, { token })).why, /signature|install/);
});

test("a re-review signs a legacy record anew as pending; the user's next accept applies it", async () => {
  await seedHandoffDraft(world); // accepting a handoff puts its notes into the latest draft
  const old = legacyRecord({ body: hoBody("state to hand over") });
  const token = await realToken();
  assert.equal(rereviewProposal(P, old.id, { token }).ok, true);
  const cur = getProposal(P, old.id);
  assert.equal(cur.sv, 2);
  assert.equal(verifyRecord(cur, proposalScope(P)), true);
  assert.equal(cur.status, "pending");
  const r = await applyProposal(P, old.id, { token });
  assert.equal(r.ok, true, r.why);
  assert.equal(rereviewProposal(P, old.id, { token }).ok, false, "only a legacy record is re-reviewed");
});

test("the batch accept skips a legacy record and says nothing was applied for it", async () => {
  const old = legacyRecord({ body: hoBody("legacy state") });
  const out = [];
  const code = await runWrapupReview({ cwd: P, out: (l) => out.push(l), ask: async () => "1", gate: async () => ({ token: await realToken() }), isTTY: false, opts: { acceptAll: true } });
  assert.equal(code, 0);
  assert.match(out.join("\n"), /Nothing to accept in a batch|RE-REVIEW/);
  assert.equal(getProposal(P, old.id).status, "pending");
  assert.equal(getProposal(P, old.id).sv, undefined);
});

test("the root id and key are made whole or not at all: many processes at once agree on one value", async () => {
  const { spawnSync, spawn } = await import("node:child_process");
  const os = await import("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-sign-race-"));
  const script = `
    const { signRecord } = await import(${JSON.stringify(new URL("../src/wrapup/sign.mjs", import.meta.url).href)});
    process.stdout.write(signRecord({ id: "x", status: "pending" }, "proj"));`;
  const run = () => new Promise((resolve) => {
    const c = spawn(process.execPath, ["--input-type=module", "-e", script], { env: (({ AD_ROOT, ...rest }) => ({ ...rest, HOME: dir, USERPROFILE: dir, NODE_TEST_CONTEXT: "" }))(process.env) });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.on("close", () => resolve(out));
  });
  const outs = await Promise.all(Array.from({ length: 12 }, run));
  assert.equal(new Set(outs).size, 1, "every process signed with the same key and root id");
  assert.match(outs[0], /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(path.join(dir, ".agent-daemon", "memory", "wrapup.rootid"), "utf8").length, 32);
  assert.deepEqual(fs.readdirSync(path.join(dir, ".agent-daemon", "memory")).filter((f) => f.endsWith(".tmp")), [], "no temp file is left behind");
  fs.rmSync(dir, { recursive: true, force: true });
  void spawnSync;
});
