// packs-2 E1L: deterministic clustering of the lessons a project keeps coming back to. A cluster needs 3 or more items over 2 or more sessions
// inside 30 days; the same input gives the same clusters and the same ids, whatever the order it arrives in.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_ITEMS, MIN_SESSIONS, NEAR_AT, WINDOW_DAYS, clusterId, clusterItems, jaccard } from "../src/packs/evolve/cluster.mjs";

const NOW = Date.UTC(2026, 11, 10, 12);
const DAY = 86_400_000;
const it = (id, text, session, daysAgo = 1, kind = "learning") => ({ id, kind, text, session, t: NOW - daysAgo * DAY });

const MIGRATION = [
  it("L1", "always run the database migration dry run before applying the migration to production", "s1", 2),
  it("L2", "run the migration dry run first: the migration to production failed without the database check", "s2", 5, "correction"),
  it("L3", "the database migration needs a dry run before production, check the migration order", "s3", 9),
];

test("the rule: 3 items over 2 sessions in 30 days", () => {
  assert.deepEqual([MIN_ITEMS, MIN_SESSIONS, WINDOW_DAYS], [3, 2, 30]);
  const c = clusterItems(MIGRATION, { now: NOW });
  assert.equal(c.length, 1);
  assert.equal(c[0].members.length, 3);
  assert.equal(c[0].sessions, 3);
  assert.deepEqual(c[0].kinds, { learning: 2, correction: 1 });
  assert.ok(c[0].terms.includes("migration"));
  assert.match(c[0].id, /^ev-[0-9a-f]{8}$/);
});

test("two items are no cluster; three in one session are no cluster; three in two sessions are", () => {
  assert.deepEqual(clusterItems(MIGRATION.slice(0, 2), { now: NOW }), []);
  assert.deepEqual(clusterItems(MIGRATION.map((x) => ({ ...x, session: "same" })), { now: NOW }), []);
  assert.equal(clusterItems(MIGRATION.map((x, i) => ({ ...x, session: i ? "b" : "a" })), { now: NOW }).length, 1);
});

test("items older than 30 days do not count, and a future date is not trusted", () => {
  const old = MIGRATION.map((x, i) => (i === 0 ? { ...x, t: NOW - 31 * DAY } : x));
  assert.deepEqual(clusterItems(old, { now: NOW }), [], "only two are in the window");
  const edge = MIGRATION.map((x, i) => (i === 0 ? { ...x, t: NOW - 30 * DAY } : x));
  assert.equal(clusterItems(edge, { now: NOW }).length, 1, "exactly 30 days is in");
  const future = MIGRATION.map((x, i) => (i === 0 ? { ...x, t: NOW + 90 * DAY } : x));
  assert.deepEqual(clusterItems(future, { now: NOW }), []);
});

test("unrelated lessons stay apart; a second topic is its own cluster; the larger cluster comes first", () => {
  const css = [
    it("L10", "the stylesheet build misses the css files when the glob is wrong, check the css glob", "s1"),
    it("L11", "css files are missing from the stylesheet build because of the glob pattern", "s2"),
    it("L12", "fix the css glob so the stylesheet build keeps every css file", "s3"),
    it("L13", "the css stylesheet glob dropped the css files again in the build", "s4"),
  ];
  const noise = [it("L20", "prefer small commits with clear messages", "s1"), it("L21", "tabs or spaces whatever the editor config says", "s2")];
  const out = clusterItems([...MIGRATION, ...css, ...noise], { now: NOW });
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((c) => c.members.length), [4, 3], "largest first");
  assert.ok(out[0].terms.includes("css") && out[1].terms.includes("migration"));
});

test("deterministic: the order of the input changes neither the clusters nor their ids", () => {
  const a = clusterItems(MIGRATION, { now: NOW });
  const b = clusterItems([...MIGRATION].reverse(), { now: NOW });
  const c = clusterItems([MIGRATION[1], MIGRATION[2], MIGRATION[0]], { now: NOW });
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a[0].id, clusterId(MIGRATION));
  assert.equal(clusterId(MIGRATION), clusterId([...MIGRATION].reverse()));
  assert.notEqual(clusterId(MIGRATION), clusterId(MIGRATION.slice(0, 2)));
});

test("odd input does not throw: not an array, empty text, no time, one-word texts", () => {
  for (const x of [undefined, null, "x", 5, {}, [null], [{}], [{ id: 1, text: "", t: NOW }], [{ id: 1, text: "word", session: "s", t: NOW }], [{ id: 1, text: "two words here", session: "s", t: "never" }]]) assert.deepEqual(clusterItems(x, { now: NOW }), []);
});

test("jaccard is the overlap of the two word sets, 0 for an empty set", () => {
  assert.equal(jaccard(new Set(["a", "b"]), new Set(["b", "c"])), 1 / 3);
  assert.equal(jaccard(new Set(), new Set(["a"])), 0);
  assert.ok(NEAR_AT > 0 && NEAR_AT < 1);
});
