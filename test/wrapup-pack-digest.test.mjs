// D6 (packs-2 P0.3): the review names what waits by pack in one line ("map 2, handoff 1, skills 1"), and one key picks a whole pack's
// tier A and B rows. Core kinds are grouped by family in plain words; a pack's kinds by the pack that brought them.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, hoBody } from "../testkit/wrapup-fixtures.mjs";
import { addProposal, updateProposal } from "../src/wrapup/store.mjs";
import { digestGroup, registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { batchOfPack, packDigest, runWrapupReview } from "../src/wrapup/review.mjs";
import { DAY_MS } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-wrapup-digest-" });
after(() => world.cleanup());
const P = world.project;
let off = () => {};
let at = Date.parse("2026-12-01T09:00:00Z");
beforeEach(async () => {
  await world.reset();
  off();
  off = registerKindsForTest([
    { name: "map-doc", tier: "A", family: "map", needs: "text", label: "map doc", counts: "other", evidence: false, schemaText: ' map-doc: "text"' },
    { name: "map-fix", tier: "C", family: "map", needs: "text", label: "map fix", counts: "other", evidence: false, schemaText: ' map-fix: "text"' },
  ], "map");
  at += 100 * DAY_MS;
});
after(() => off());

const add = (kind, extra = {}) => addProposal(P, { kind, title: `${kind} ${Math.random().toString(36).slice(2, 6)}`, session: "s1", ...extra }, { now: (at += 1000) });
const seed = () => [
  add("handoff", { body: hoBody("state") }),
  add("map-doc", { text: "a map section is stale" }),
  add("map-doc", { text: "another map section is stale" }),
  add("map-fix", { text: "re-anchor a section" }),
  add("skill-update", { target: "deploy", diff: "+x" }),
  add("learning", { text: "a lasting fact about this repo" }),
];

test("the digest groups core kinds by family and a pack's kinds by the pack, most first", () => {
  const rows = seed();
  assert.equal(packDigest(rows), "map 3, handoff 1, notes 1, skills 1");
  assert.deepEqual(["handoff", "map-doc", "skill-new", "doc-update", "learning", "memory-stale", "test-gap", "rule-suggest", "backlog-item", "eval-case", "setup-hint"].map(digestGroup), ["handoff", "map", "skills", "docs", "notes", "memory", "test gaps", "rules", "backlog", "evals", "hints"]);
  assert.equal(packDigest([]), "");
});

test("review --list prints the digest line before the rows, with the pending ones only", async () => {
  const rows = seed();
  updateProposal(P, rows[0].id, { status: "rejected" });
  const out = [];
  assert.equal(await runWrapupReview({ cwd: P, out: (l) => out.push(l), ask: async () => "q", gate: async () => ({}), isTTY: false, opts: { list: true }, now: at + 1 }), 0);
  const text = out.join("\n");
  assert.match(text, /Wrap-up proposals \(5 waiting\):\nBy pack: map 3, notes 1, skills 1\n/);
  assert.ok(!/handoff 1/.test(text), "a rejected one is not in it");
  // nothing waiting: no digest line
  const none = [];
  await runWrapupReview({ cwd: P, out: (l) => none.push(l), ask: async () => "q", gate: async () => ({}), isTTY: false, opts: { list: true, kind: "rule" }, now: at + 1 });
  assert.ok(!none.join("\n").includes("By pack"));
});

test("the interactive review shows the digest and `b PACK` picks that pack's tier A and B rows on this page (like `a`), says how many are on other pages, never tier C or flagged ones", async () => {
  const rows = seed();
  for (let i = 0; i < 12; i++) add("map-doc", { text: `map section number ${i} is stale` }); // 15 map rows: more than a page
  updateProposal(P, rows[1].id, { flagged: true, flags: ["x"] });
  const out = [];
  const answers = ["b map", "b skills", "b nothing-here", "q"];
  assert.equal(await runWrapupReview({ cwd: P, out: (l) => out.push(l), ask: async () => answers.shift() ?? "q", gate: async () => ({ refused: "no token here" }), isTTY: true, opts: {}, now: at + 1 }), 0);
  const text = out.join("\n");
  assert.match(text, /By pack: map 15, handoff 1, notes 1, skills 1/);
  assert.match(text, /b PACK pick that pack's tier A\/B on this page/);
  // 15 map rows sort first (the flagged map-doc, a map-doc, the tier C map-fix, then 12 map-docs): page one holds 10, so 8 can be picked there and 5 wait on page two
  assert.match(text, /Picked 8 on this page from map, 5 more on other pages \(go there with n\) \(tier A and B; tier C and flagged rows stay unpicked/);
  assert.match(text, /Nothing to pick for skills \(names are in the By pack line; tier C and flagged rows are never batched\)/, "skills are tier C");
  assert.match(text, /Nothing to pick for nothing-here/);
});

test("batchOfPack: the pack's name is matched without case; only tier A and B, unflagged, current-version rows", () => {
  const rows = seed();
  const asRows = rows.map((r) => ({ ...r }));
  assert.deepEqual(batchOfPack(asRows, "MAP").map((r) => r.kind), ["map-doc", "map-doc"]);
  assert.deepEqual(batchOfPack(asRows, "handoff").map((r) => r.kind), ["handoff"]);
  assert.deepEqual(batchOfPack(asRows, "skills"), [], "tier C is never batched");
  assert.deepEqual(batchOfPack(asRows.map((r) => ({ ...r, sv: undefined })), "map"), [], "an older-version record is re-reviewed by hand");
  assert.deepEqual(batchOfPack(asRows.map((r) => ({ ...r, flagged: true })), "map"), []);
});
