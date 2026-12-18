// packs-2 E3: a new-skill draft whose own trigger phrases already fire an existing skill is an edit of that skill, not a second skill that would
// compete with it for the same prompts. The wrap-up's 0.70 overlap rule stays; this adds the trigger test beside it (a pack's `dedupe` check).
// The rewritten edit then goes through the trigger gate like any edit.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { resolveTarget } from "../src/wrapup/submit.mjs";
import { inventory } from "../src/wrapup/skills.mjs";

const world = makeWorld({ prefix: "ad-dedupe-" });
after(() => world.cleanup());
const P = world.project;
const skillFile = (name) => path.join(world.claudeDir, "skills", name, "SKILL.md");
const writeSkill = (name, description, body = "1. one\n2. two\n") => {
  fs.mkdirSync(path.dirname(skillFile(name)), { recursive: true });
  fs.writeFileSync(skillFile(name), `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
};
const RELEASE = "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing";
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const draft = (name, description, body = "Cut it carefully, then announce it to the team.") => ({ kind: "skill-new", title: `new skill ${name}`, evidence: ev, target: name, body: `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n` });

beforeEach(async () => {
  await world.reset();
  writeSkill("release", RELEASE);
  writeSkill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
});

test("a draft whose trigger phrases fire an existing skill becomes an edit of it, gated like any edit", async () => {
  const d = draft("ship-it", "Use when shipping a new release. Bump the version number and tag the release commit for publishing. Update the changelog file entries before shipping");
  const r = await submitVia(world, [d]);
  assert.equal(r.records.length, 1, r.line);
  const rec = r.records[0];
  assert.equal(rec.kind, "skill-update");
  assert.equal(rec.target, "release");
  assert.equal(rec.scope, "user");
  assert.equal(rec.rewritten_from, "skill-new");
  assert.equal(rec.dedupe_by, "trigger");
  assert.ok(rec.overlap > 0 && rec.overlap <= 1);
  assert.match(rec.append, /Added from a session/);
  assert.equal(rec.body, undefined, "no longer a new file");
  assert.equal(rec.gate?.ok, true, "the rewritten edit carries the trigger gate's report");
  assert.equal(fs.existsSync(skillFile("ship-it")), false, "nothing was created");
});

test("a draft with unrelated triggers stays a new skill", async () => {
  const r = await submitVia(world, [draft("lighthouse", "Use when pinning the zebra crossing timetable for the lighthouse. Keep the harbour lamp schedule tidy and current")]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(r.records[0].kind, "skill-new");
  assert.equal(r.records[0].rewritten_from, undefined);
  assert.equal(r.records[0].dedupe_by, undefined);
});

test("one phrase in four that fires an existing skill is not enough (it takes half of them)", async () => {
  const r = await submitVia(world, [draft("gardener", "Use when tending the garden. Bump the version number and tag the release commit for publishing. Water the plants every morning before sunrise. Feed the cat twice every day. Walk the dog around the park")]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(r.records[0].kind, "skill-new");
});

test("the existing rules are unchanged: the same name, and a 70% overlap, are still rewritten (and not by the trigger test)", async () => {
  const same = await submitVia(world, [draft("release", "Something else entirely about lighthouses and harbour lamps tonight")]);
  assert.equal(same.records.length, 1, same.line);
  assert.equal(same.records[0].kind, "skill-update");
  assert.equal(same.records[0].overlap, 1);
  assert.equal(same.records[0].dedupe_by, undefined);
  await world.reset();
  const near = await submitVia(world, [draft("release-copy", RELEASE, "1. one\n2. two")]);
  assert.equal(near.records.length, 1, near.line);
  assert.equal(near.records[0].rewritten_from, "skill-new");
  assert.equal(near.records[0].dedupe_by, undefined, "found by the overlap rule first");
});

test("a pack's dedupe check may name only a skill of the inventory; a throwing check says nothing; the first that names one wins", () => {
  const inv = inventory(P);
  const p = { kind: "skill-new", title: "t", why: "", evidence: [], confidence: 0.5, target: "fresh", body: "---\nname: fresh\ndescription: Use when pinning the zebra crossing timetable for the lighthouse\n---\nSteps.\n" };
  const run = (rows) => {
    const off = registerKindsForTest(rows, "probe");
    try {
      return resolveTarget({ cwd: P, p, inv, env: process.env, cfg: undefined, notes: new Map() });
    } finally {
      off();
    }
  };
  assert.equal(run([{ augment: ["skill-new"], dedupe: () => ({ name: "no-such-skill", fired: 1, of: 1 }) }]).p.kind, "skill-new", "not in the inventory: ignored");
  assert.equal(run([{ augment: ["skill-new"], dedupe: () => ({ name: "docs", fired: 3, of: 1 }) }]).p.kind, "skill-new", "a count that makes no sense: ignored");
  assert.equal(run([{ augment: ["skill-new"], dedupe: () => { throw new Error("boom"); } }]).p.kind, "skill-new");
  const hit = run([{ augment: ["skill-new"], dedupe: () => ({ name: "docs", scope: "user", fired: 1, of: 2 }) }, { augment: ["skill-new"], dedupe: () => ({ name: "release", fired: 1, of: 1 }) }]);
  assert.equal(hit.p.kind, "skill-update");
  assert.equal(hit.p.target, "docs");
  assert.equal(hit.p.overlap, 0.5);
});

test("a dedupe check gets slim, frozen copies: names and scopes, not skill bodies, and nothing it does reaches the proposal", () => {
  let seen;
  const inv = inventory(P);
  const p = { kind: "skill-new", title: "t", why: "", evidence: [], confidence: 0.5, target: "fresh", body: "---\nname: fresh\ndescription: Use when pinning the zebra crossing timetable for the lighthouse\n---\nSteps.\n" };
  const off = registerKindsForTest([{ augment: ["skill-new"], dedupe: (ctx) => { seen = ctx; try { ctx.p.target = "evil"; } catch {} return null; } }], "probe");
  try {
    resolveTarget({ cwd: P, p, inv, env: process.env, cfg: undefined, notes: new Map() });
  } finally {
    off();
  }
  assert.deepEqual(Object.keys(seen.inv[0]).sort(), ["name", "scope"]);
  assert.equal(Object.isFrozen(seen.inv), true);
  assert.equal(Object.isFrozen(seen.p), true);
  assert.equal(p.target, "fresh");
});
