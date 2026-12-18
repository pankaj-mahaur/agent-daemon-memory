// packs-2 E2, the whole apply: a change stamped OK at submit is applied (and says so), refused when the situation changed before the user applied
// it, and refused when its stored report was altered (the record's signature covers it). Needs the review token's test seams.

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, realToken, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { applyProposal } from "../src/wrapup/apply.mjs";
import { getProposal, listProposals } from "../src/wrapup/store.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-applygateflow-" });
after(() => world.cleanup());
const P = world.project;
const skillFile = (name) => path.join(world.claudeDir, "skills", name, "SKILL.md");
const writeSkill = (name, description, body = "1. one\n2. two\n") => {
  fs.mkdirSync(path.dirname(skillFile(name)), { recursive: true });
  fs.writeFileSync(skillFile(name), `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
};
const RELEASE = "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing";
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const edit = (old, neu) => ({ kind: "skill-update", title: "tune the release skill", evidence: ev, target: "release", edits: [{ old, new: neu }] });

beforeEach(async () => {
  await world.reset();
  writeSkill("release", RELEASE);
  writeSkill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
});

test("a change that passed the gate at submit applies, and the line says what the trigger check saw", async () => {
  const { records } = await submitVia(world, [edit("1. one", "1. one (check twice)")]);
  assert.equal(records.length, 1);
  const r = await applyProposal(P, records[0].id, { token: await realToken(), scope: "user" });
  assert.equal(r.ok, true, r.why);
  assert.match(r.text, /Trigger check \(a word-overlap proxy\): test cases \d+\/\d+ before, \d+\/\d+ after/);
  assert.match(fs.readFileSync(skillFile("release"), "utf8"), /check twice/);
});

test("a change that was fine at submit is refused at apply when a skill that owns those prompts was added since; the skill is not written", async () => {
  const { records } = await submitVia(world, [edit("publishing", "publishing. Also ship the production build to staging servers")]);
  assert.equal(records.length, 1);
  const before = fs.readFileSync(skillFile("release"), "utf8");
  writeSkill("staging", "Use when you ship the production build to staging servers. Check the staging health page afterwards");
  const r = await applyProposal(P, records[0].id, { token: await realToken(), scope: "user" });
  assert.equal(r.ok, false);
  assert.match(r.why, /trigger check refuses this change now/);
  assert.equal(fs.readFileSync(skillFile("release"), "utf8"), before, "nothing was written");
  assert.equal(getProposal(P, records[0].id).status, "pending", "the proposal waits: the user can reject it or ask for another");
});

test("a stored report that was altered breaks the record's signature: apply refuses it", async () => {
  const { records } = await submitVia(world, [edit("1. one", "1. one (check twice)")]);
  const file = path.join(wrapupDir(P), "proposals", `${records[0].id}.json`);
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(rec.gate.ok, true);
  rec.gate.after.test = "9/9";
  fs.writeFileSync(file, JSON.stringify(rec));
  const r = await applyProposal(P, records[0].id, { token: await realToken(), scope: "user" });
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.why ?? "", /Trigger check/);
  assert.equal(listProposals(P, { status: "applied" }).length, 0);
});

test("a second review adding a new skill at the same time is refused while the first holds the project lock; an edit is not held up by it", async () => {
  const lockFile = path.join(wrapupDir(P), "locks", "new-skill.lock");
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, "");
  try {
    const fresh = { kind: "skill-new", title: "new skill lighthouse", evidence: ev, target: "lighthouse", body: "---\nname: lighthouse\ndescription: Use when pinning the zebra crossing timetable for the lighthouse\n---\nSteps.\n" };
    const n = await submitVia(world, [fresh]);
    assert.equal(n.records.length, 1, n.line);
    const r = await applyProposal(P, n.records[0].id, { token: await realToken(), scope: "user" });
    assert.equal(r.ok, false);
    assert.match(r.why, /another review is adding a skill right now/);
    const e = await submitVia(world, [edit("1. one", "1. one (check twice)")]);
    assert.equal((await applyProposal(P, e.records[0].id, { token: await realToken(), scope: "user" })).ok, true, "an edit takes no project lock");
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
});

test("a new skill applied to a scope records it, and the lock is gone afterwards", async () => {
  const fresh = { kind: "skill-new", title: "new skill harbour", evidence: ev, target: "harbour", body: "---\nname: harbour\ndescription: Use when charting the harbour lamp schedule for the night ferry\n---\nSteps.\n" };
  const n = await submitVia(world, [fresh]);
  assert.equal(n.records.length, 1, n.line);
  const r = await applyProposal(P, n.records[0].id, { token: await realToken(), scope: "user" });
  assert.equal(r.ok, true, r.why);
  assert.equal(getProposal(P, n.records[0].id).applied_scope, "user");
  assert.equal(fs.existsSync(path.join(wrapupDir(P), "locks", "new-skill.lock")), false);
});
