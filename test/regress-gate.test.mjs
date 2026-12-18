// packs-2 E2: the trigger regression gate. The simulator (regress.mjs) is pure and lexical: an edit is refused when the test-split score falls, a
// case that passed now fails, or another skill's prompts now fire this skill. Through the wrap-up submit, a change to an existing skill that
// regresses is refused (nothing stored), and one that does not is stored with its report stamped into the signed record.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { evaluate, fires, regress } from "../src/packs/evolve/regress.mjs";
import { skillTokens } from "../src/packs/trigger-score.mjs";
import { verifyRecord } from "../src/wrapup/sign.mjs";
import { proposalScope } from "../src/wrapup/store.mjs";

const tok = (description, name = "release") => skillTokens({ name, description });
const c = (id, text, expect, split) => ({ id, text, expect, split });
const RELEASE = "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing";
const CASES = [
  c("00000001", "bump the version number for this release", "fire", "train"),
  c("00000002", "update the changelog file entries please", "fire", "train"),
  c("00000003", "tag the release commit for publishing", "fire", "train"),
  c("00000004", "bump the version number and tag the release commit", "fire", "test"),
  c("00000005", "update the changelog file entries now", "fire", "test"),
  c("00000006", "write documentation pages for the public api", "skip", "train"),
  c("00000007", "deploy the application to production servers", "skip", "test"),
];

test("a harmless edit passes: the same scores, no flips, no steals, and a report of counts and ids only", () => {
  const r = regress({ name: "release", cases: CASES, before: tok(RELEASE), after: tok(`${RELEASE} and then announce it`), others: [] });
  assert.equal(r.ok, true, r.why);
  assert.deepEqual(r.before, { train: "4/4", test: "3/3" });
  assert.deepEqual(r.after, { train: "4/4", test: "3/3" });
  assert.deepEqual(r.flips, []);
  assert.deepEqual(r.steals, []);
  assert.equal(r.why, null);
  assert.equal(r.cases, CASES.length);
  assert.doesNotMatch(JSON.stringify(r), /bump the version|changelog file/, "no case text in the report");
});

test("an edit that lowers the test-split score is refused", () => {
  const r = regress({ name: "release", cases: CASES, before: tok(RELEASE), after: tok("Use when preparing a release. Tag the release commit for publishing"), others: [] });
  assert.equal(r.ok, false);
  assert.match(r.why, /test-split score falls from 3\/3 to \d\/3/);
  assert.ok(r.flips.length > 0);
});

test("an edit that flips a passing case is refused even when the test split holds", () => {
  // the train case "bump the version number for this release" loses its words, the two test cases keep theirs
  const before = tok("Use when preparing a release. Bump the version number for this release, update the changelog file entries, and tag the release commit for publishing");
  const cases = [c("00000001", "bump the version number for this release", "fire", "train"), c("00000002", "update the changelog file entries now", "fire", "test"), c("00000003", "tag the release commit for publishing", "fire", "test")];
  assert.equal(regress({ name: "release", cases, before, after: before, others: [] }).ok, true);
  const afterTokens = tok("Update the changelog file entries, and tag the release commit for publishing");
  const r = regress({ name: "release", cases, before, after: afterTokens, others: [] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.flips, ["00000001"]);
  assert.match(r.why, /1 case that passed now fail/);
  assert.doesNotMatch(r.why, /test-split/, "only the train case fell");
});

test("an edit that makes the skill fire for another skill's prompts is refused, naming the skill", () => {
  const others = [{ name: "deploy", cases: [c("0000000a", "deploy the application to production servers", "fire", "train"), c("0000000b", "run the smoke tests after the rollout", "fire", "test"), c("0000000c", "never fires anything here at all", "skip", "train")] }];
  const stolen = `${RELEASE}. Also deploy the application to production servers`;
  const r = regress({ name: "release", cases: CASES, before: tok(RELEASE), after: tok(stolen), others });
  assert.equal(r.ok, false);
  assert.deepEqual(r.steals, [{ skill: "deploy", id: "0000000a" }]);
  assert.match(r.why, /would now fire for 1 prompt from deploy/);
  // a prompt that already fired this skill before the edit is not a theft; a should-not-fire case of another skill does not count
  const pre = tok(stolen);
  assert.deepEqual(regress({ name: "release", cases: [], before: pre, after: pre, others }).steals, []);
  assert.equal(regress({ name: "release", cases: CASES, before: tok(RELEASE), after: tok(RELEASE), others: [{ name: "deploy", cases: [c("0000000d", "deploy the application to production servers", "skip", "train")] }] }).ok, true);
});

test("a skill is not its own other skill", () => {
  const others = [{ name: "release", cases: [c("0000000e", "bump the version number for this release", "fire", "train")] }];
  assert.deepEqual(regress({ name: "release", cases: [], before: tok("Handle things"), after: tok(RELEASE), others }).steals, []);
});

test("evaluate counts each split; a case passes exactly when the skill fires for a should-fire and not for a should-not-fire", () => {
  const e = evaluate(CASES, tok(RELEASE));
  assert.deepEqual([e.train, e.test], [{ n: 4, pass: 4 }, { n: 3, pass: 3 }]);
  assert.equal(e.passing.size, 7);
  assert.equal(fires("bump the version number for this release", tok(RELEASE)), true);
  assert.equal(fires("deploy the application to production servers", tok(RELEASE)), false);
  assert.equal(fires("a b", tok(RELEASE)), false, "a short prompt never fires");
  assert.deepEqual(evaluate([], tok(RELEASE)).test, { n: 0, pass: 0 });
});

test("the simulator imports nothing but the shared scorer (pure, no I/O)", () => {
  const src = fs.readFileSync(new URL("../src/packs/evolve/regress.mjs", import.meta.url), "utf8");
  const imports = [...src.matchAll(/^import .* from "([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["../trigger-score.mjs"]);
});

// ---- through the wrap-up submit -------------------------------------------------------------------------------------------------------------------

const world = makeWorld({ prefix: "ad-regress-" });
after(() => world.cleanup());
const P = world.project;
const skillFile = (name) => path.join(world.claudeDir, "skills", name, "SKILL.md");
const writeSkill = (name, description, body = "1. one\n2. two\n") => {
  fs.mkdirSync(path.dirname(skillFile(name)), { recursive: true });
  fs.writeFileSync(skillFile(name), `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
};
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const edit = (old, neu, target = "release") => ({ kind: "skill-update", title: "tune the release skill", evidence: ev, target, edits: [{ old, new: neu }] });

beforeEach(async () => {
  await world.reset();
  writeSkill("release", RELEASE);
  writeSkill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
  writeSkill("deploy", "Use when deploying the application to production servers. Run the smoke tests after the rollout finishes");
});

test("submit: a change that regresses the skill's triggers is refused and nothing is stored", async () => {
  const r = await submitVia(world, [edit("Bump the version number, update the changelog file entries, and tag the release commit for publishing", "Handle miscellaneous things")]);
  assert.equal(r.records.length, 0);
  assert.match(r.line, /trigger check refuses this change: the test-split score falls/);
});

test("submit: a change that steals another skill's prompts is refused, naming it", async () => {
  const r = await submitVia(world, [edit("tag the release commit for publishing", "tag the release commit for publishing. Also deploy the application to production servers")]);
  assert.equal(r.records.length, 0);
  assert.match(r.line, /trigger check refuses this change/);
  assert.match(r.line, /deploy/);
  assert.equal(fs.readFileSync(skillFile("release"), "utf8").includes("Also deploy"), false, "submit never writes the skill");
});

test("submit: a body-only change passes, and the report is stamped into the signed record", async () => {
  const r = await submitVia(world, [edit("1. one", "1. one (check twice)")]);
  assert.equal(r.records.length, 1, r.line);
  const rec = r.records[0];
  assert.equal(rec.gate.ok, true);
  assert.equal(rec.gate.skill, "release");
  assert.match(rec.gate.before.test, /^\d+\/\d+$/);
  assert.deepEqual(rec.gate.before, rec.gate.after);
  assert.equal(verifyRecord(rec, proposalScope(P)), true, "the signature covers the stamped report");
  // altering the stored report breaks the signature
  assert.equal(verifyRecord({ ...rec, gate: { ...rec.gate, ok: false } }, proposalScope(P)), false);
  assert.equal(verifyRecord({ ...rec, gate: undefined }, proposalScope(P)), false);
});

test("submit: a draft the dedup rewrites into an edit is gated like any edit, and a brand-new skill has no before to judge", async () => {
  const dup = { kind: "skill-new", title: "release again", evidence: ev, target: "release-again", body: `---\nname: release-again\ndescription: ${RELEASE}\n---\none two one two\n` };
  const r = await submitVia(world, [dup]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(r.records[0].kind, "skill-update");
  assert.equal(r.records[0].rewritten_from, "skill-new");
  assert.equal(r.records[0].gate?.ok, true);
  const fresh = { kind: "skill-new", title: "lighthouse", evidence: ev, target: "lighthouse", body: "---\nname: lighthouse\ndescription: Use when pinning the zebra crossing timetable for the lighthouse\n---\nSteps.\n" };
  const n = await submitVia(world, [fresh]);
  assert.equal(n.records.length, 1, n.line);
  assert.equal(n.records[0].gate, undefined);
});

// (the packs can be switched off only by the user's sealed setting: the env may only tighten, and "off" is not tighter)
const ownRoot = adRoot() === world.root;
const SEALED = { skip: !ownRoot && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };

test("submit: with the packs off (the user's sealed setting) the gate is off too", SEALED, async (t) => {
  writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(world.root, ...rel), { force: true }); });
  const r = await submitVia(world, [edit("Bump the version number, update the changelog file entries, and tag the release commit for publishing", "Handle miscellaneous things")]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(r.records[0].gate, undefined);
});
