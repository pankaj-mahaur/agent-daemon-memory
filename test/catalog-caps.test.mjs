// The hard caps: items per sub and category, categories, items in all, and bytes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { LIMITS } from "../src/catalog/build/schema.mjs";
import { capFindings, sizeFindings } from "../src/catalog/build/caps.mjs";
import { syntheticBundles, syntheticItems, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";

const meta = (i, category, sub, status = "accepted") => ({ meta: { id: `x-${i}`, category, sub, status } });
const many = (n, category, sub, status) => Array.from({ length: n }, (_, i) => meta(`${category}-${sub(i)}-${i}`, category, sub(i), status));
const taxonomyOf = (categories, subs) => ({ categories: Object.fromEntries(Array.from({ length: categories }, (_, i) => [`c${i}`, { subs: Object.fromEntries(Array.from({ length: subs }, (_, j) => [`s${j}`, {}])) }])) });
const rules = (found) => found.map((f) => `${f.rule} ${f.message}`);

test("the caps are the decided numbers", () => {
  assert.deepEqual(
    [LIMITS.itemsPerCategory, LIMITS.itemsPerSub, LIMITS.subsPerCategory, LIMITS.categories, LIMITS.items, LIMITS.totalBytes, LIMITS.sourceBytes],
    [60, 14, 9, 24, 800, 8 * 1024 * 1024, 8 * 1024 * 1024],
  );
  assert.deepEqual(
    [LIMITS.files["catalog.json"], LIMITS.files["rows.jsonl"], LIMITS.files["postings.json"], LIMITS.files["relations.json"], LIMITS.files["bundles.json"], LIMITS.files.SHA256SUMS, LIMITS.shardBytes, LIMITS.shards, LIMITS.copiedBytes, LIMITS.noticesBytes],
    [4 * 1024, 600 * 1024, 1.5 * 1024 * 1024, 100 * 1024, 120 * 1024, 8 * 1024, 700 * 1024, 24, 250 * 1024, 100 * 1024],
  );
});

test("14 live items per sub, 60 per category", () => {
  const taxonomy = taxonomyOf(1, 9);
  assert.deepEqual(capFindings({ taxonomy, items: many(14, "c0", () => "s0") }), []);
  assert.deepEqual(rules(capFindings({ taxonomy, items: many(15, "c0", () => "s0") })), ["CK-34 c0/s0 holds 15 live items (at most 14)"]);
  assert.deepEqual(capFindings({ taxonomy, items: [...many(14, "c0", () => "s0"), ...many(3, "c0", () => "s0", "retired")] }), [], "retired items are not live");
  assert.deepEqual(capFindings({ taxonomy, items: many(60, "c0", (i) => `s${i % 9}`) }), []);
  assert.deepEqual(rules(capFindings({ taxonomy, items: many(61, "c0", (i) => `s${i % 9}`) })), ["CK-34 c0 holds 61 items (at most 60)"]);
});

test("9 subs, 24 categories, 800 items", () => {
  assert.deepEqual(rules(capFindings({ taxonomy: taxonomyOf(1, 10), items: [] })), ["CK-34 c0 has 10 subs (at most 9)"]);
  assert.deepEqual(capFindings({ taxonomy: taxonomyOf(24, 1), items: [] }), []);
  assert.deepEqual(rules(capFindings({ taxonomy: taxonomyOf(25, 1), items: [] })), ["CK-34 25 categories (at most 24)"]);
  const items = Array.from({ length: 801 }, (_, i) => meta(i, `c${i % 24}`, `s${i % 9}`));
  assert.ok(rules(capFindings({ taxonomy: taxonomyOf(24, 9), items })).includes("CK-34 801 items (at most 800)"));
});

test("shipped byte caps: each file, each shard, the groups and the whole", () => {
  const files = (entries) => new Map(entries.map(([name, size]) => [name, Buffer.alloc(size)]));
  assert.deepEqual(sizeFindings(files([["rows.jsonl", 600 * 1024], ["shards/debug.jsonl", 700 * 1024]])), []);
  assert.match(rules(sizeFindings(files([["rows.jsonl", 600 * 1024 + 1]])))[0], /^CK-93 rows\.jsonl is 614401 bytes \(at most 614400\)$/);
  assert.match(rules(sizeFindings(files([["shards/debug.jsonl", 700 * 1024 + 1]])))[0], /shards\/debug\.jsonl/);
  assert.match(rules(sizeFindings(files([["taxonomy.json", 200 * 1024], ["vocab.json", 60 * 1024]])))[0], /copied data files/);
  assert.match(rules(sizeFindings(files([["notices/THIRD_PARTY_NOTICES.md", 100 * 1024 + 1]])))[0], /notices/);
  assert.match(rules(sizeFindings(files(Array.from({ length: 25 }, (_, i) => [`shards/c${i}.jsonl`, 1])))).join(), /25 shards \(at most 24\)/);
  const big = Array.from({ length: 12 }, (_, i) => [`shards/c${i}.jsonl`, 700 * 1024]);
  assert.match(rules(sizeFindings(files(big))).join(), /whole catalog/);
});

test("a tree over a cap does not build", (t) => {
  const items = syntheticItems(15, { bodyWords: 30 }).map((i) => {
    const meta = { ...i.meta, category: "debug", sub: "triage" };
    return { ...i, meta };
  });
  assert.throws(() => buildCatalog(writeCatalog(tempDir(t), { items }), { version: "9.9.9" }), /debug\/triage holds 15 live items/);
});

test("the synthetic 800-item tree builds inside every cap", (t) => {
  const items = syntheticItems(800);
  assert.deepEqual(syntheticItems(800).at(-1), items.at(-1), "the generator is seeded");
  const dir = writeCatalog(tempDir(t), { items, bundles: syntheticBundles(items) });
  const start = performance.now();
  const built = buildCatalog(dir, { version: "9.9.9" });
  const ms = performance.now() - start;
  assert.equal(Object.keys(built.lock.items).length, 800);
  assert.deepEqual(sizeFindings(built.files), []);
  const bytes = (name) => built.files.get(name).length;
  t.diagnostic(`800 items: build ${ms.toFixed(0)} ms, rows ${bytes("rows.jsonl")} B, relations ${bytes("relations.json")} B, bundles ${bytes("bundles.json")} B, postings ${bytes("postings.json")} B, total ${[...built.files.values()].reduce((n, b) => n + b.length, 0)} B`);
  assert.ok(ms < 20_000, `${ms} ms`);
});
