// D6 (packs-2 P0.3): at most 3 non-learning proposals are kept per session; the 4th is refused with a reason. Notes (learnings) do not
// count and the global 8 stays. The count is per session, across submits, whatever has become of the earlier ones.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { listProposals, updateProposal } from "../src/wrapup/store.mjs";
import { KINDS, countClass, registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { MAX_NONLEARNING_PER_SESSION, MAX_PER_SESSION } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-wrapup-cap-" });
after(() => world.cleanup());
const EV = "rename parse to parseText in src/parser.js and update the docs";
beforeEach(async () => {
  await world.reset();
});

const handoff = (i) => ({ kind: "handoff", title: `h${i}`, body: `state number ${i}` });
const gap = (i) => ({ kind: "test-gap", title: `g${i}`, text: `the parser has no test for case number ${i}` });
const note = (i) => ({ kind: "learning", title: `n${i}`, evidence: [EV], text: `a lasting fact number ${i} about this repo` });
const send = (proposals, session) => submitVia(world, proposals, { session, chunk: false });

test("the cap is 3 and learnings are not counted by it", () => {
  assert.equal(MAX_NONLEARNING_PER_SESSION, 3);
  assert.equal(MAX_PER_SESSION, 8);
  for (const k of ["learning", "recurring-mistake"]) assert.equal(countClass(k), "learning", k);
  for (const k of ["handoff", "test-gap", "doc-update", "skill-new", "skill-update", "memory-file", "memory-stale", "backlog-item", "eval-case", "rule-suggest", "setup-hint"]) assert.equal(countClass(k), "other", k);
});

test("the 4th non-learning proposal in a session is refused with a reason; the first three are kept", async () => {
  const { records, line } = await send([handoff(1), gap(2), handoff(3), gap(4), handoff(5)], "cap-a");
  assert.deepEqual(records.map((r) => r.title), ["h1", "g2", "h3"]);
  assert.match(line, /saved 3 for the user's review/);
  assert.match(line, /dropped 2: over the 3 non-learning proposals per session \(notes do not count\) x2/);
});

test("learnings do not count: 3 non-learning and 5 notes fill the global 8, in any order", async () => {
  const a = await send([note(1), note(2), handoff(1), note(3), gap(2), note(4), handoff(3), note(5)], "cap-b");
  assert.equal(a.records.length, 8, a.line);
  assert.equal(a.records.filter((r) => r.kind === "learning").length, 5);
  // and the global 8 still holds on top of it
  const more = await send([note(6)], "cap-b");
  assert.equal(more.records.length, 0);
  assert.match(more.line, /this session already has 8 proposals saved/);
  // a session of only notes is limited by the 8 alone
  const only = await send(Array.from({ length: 8 }, (_, i) => note(10 + i)), "cap-c");
  assert.equal(only.records.length, 8);
});

test("the count is per session and across submits: a second submit in the session starts from what the first stored", async () => {
  const one = await send([handoff(1), gap(2)], "cap-d");
  assert.equal(one.records.length, 2);
  const two = await send([handoff(3), gap(4), handoff(5)], "cap-d");
  assert.deepEqual(two.records.map((r) => r.title), ["h3"], "only one place was left");
  assert.match(two.line, /over the 3 non-learning proposals per session/);
  // another session starts at zero
  const other = await send([handoff(6), gap(7), handoff(8)], "cap-e");
  assert.equal(other.records.length, 3);
  assert.equal(listProposals(world.project).length, 6, "2 + 1 + 3");
});

test("what became of a stored proposal does not give its place back (rejected, applied, expired still count)", async () => {
  const one = await send([handoff(1), gap(2), handoff(3)], "cap-f");
  for (const [r, status] of [[one.records[0], "rejected"], [one.records[1], "applied"], [one.records[2], "expired"]]) updateProposal(world.project, r.id, { status });
  const more = await send([handoff(4)], "cap-f");
  assert.equal(more.records.length, 0);
  assert.match(more.line, /over the 3 non-learning/);
});

test("a pack's kind counts by its row: counts \"other\" is capped, counts \"learning\" is not", async () => {
  const off = registerKindsForTest([
    { name: "pkx-other", tier: "A", family: "pkx", needs: "text", label: "pkx other", counts: "other", evidence: false, schemaText: ' pkx-other: "text"' },
    { name: "pkx-note", tier: "A", family: "pkx", needs: "text", label: "pkx note", counts: "learning", evidence: false, schemaText: ' pkx-note: "text"' },
  ], "pkx");
  try {
    assert.deepEqual([KINDS["pkx-other"].pack, countClass("pkx-other"), countClass("pkx-note")], ["pkx", "other", "learning"]);
    const text = (kind, i) => ({ kind, title: `${kind}${i}`, text: `pack proposal number ${i} for this repo` });
    const r = await send([text("pkx-other", 1), text("pkx-other", 2), text("pkx-other", 3), text("pkx-other", 4), text("pkx-note", 5), text("pkx-note", 6)], "cap-g");
    assert.deepEqual(r.records.map((x) => x.title), ["pkx-other1", "pkx-other2", "pkx-other3", "pkx-note5", "pkx-note6"]);
    assert.match(r.line, /over the 3 non-learning/);
  } finally {
    off();
  }
});

test("a refused proposal is not stored and does not use up the session's count of what was saved", async () => {
  const r = await send([{ kind: "bogus", title: "x" }, handoff(1), { kind: "guard-rule", title: "r" }, gap(2), handoff(3)], "cap-h");
  assert.equal(r.records.length, 3, "invalid ones take no place");
  assert.equal(listProposals(world.project).length, 3);
});
