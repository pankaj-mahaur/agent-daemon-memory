// The size budgets of the shipped data: the repo's own catalog is inside them, and the number the
// release report projects from still matches what the build makes of an item of the planned size.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { PLANNED, projectionLine } from "../scripts/release-catalog-check.mjs";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { sizeFindings } from "../src/catalog/build/caps.mjs";
import { LIMITS } from "../src/catalog/build/schema.mjs";
import { CATALOG_DIR, syntheticBundles, syntheticItems, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";

const bytes = (files) => [...files.values()].reduce((n, b) => n + b.length, 0);
const gzip = (files) => gzipSync(Buffer.concat([...files.values()])).length;

test("the two budgets of the whole catalog: 8 MiB raw, 3 MiB gzip added to the tarball", () => {
  assert.equal(LIMITS.totalBytes, 8 * 1024 * 1024);
  assert.equal(LIMITS.growthBytes, 3 * 1024 * 1024);
});

test("the repo's catalog is inside every cap", (t) => {
  const { files, index } = buildCatalog(CATALOG_DIR);
  assert.deepEqual(sizeFindings(files), []);
  assert.ok(gzip(files) <= LIMITS.growthBytes, `${gzip(files)} B gzip`);
  assert.ok(files.get("rows.jsonl").length / index.rows.length <= 700, "a row is at most 700 bytes on average");
  t.diagnostic(projectionLine(files, index.rows.length));
});

test("an item of the planned size ships about as many bytes as the projection says", (t) => {
  // About 11.3 KB of source an item: the text of the item and one reference file.
  const items = syntheticItems(100, { bodyWords: 815 });
  items.forEach((item, i) => {
    const line = items[(i + 7) % items.length].md.split("## Steps\n\n")[1].split("\n")[0];
    item.refs = { "stack-notes": `# Stack notes\n\n${`${line}\n\n`.repeat(3)}` };
  });
  const source = items.reduce((n, i) => n + i.md.length + i.refs["stack-notes"].length + JSON.stringify(i.meta).length, 0) / items.length;
  assert.ok(source > 10_000 && source < 13_000, `${source} B of source an item`);
  const { files } = buildCatalog(writeCatalog(tempDir(t), { items, bundles: syntheticBundles(items, 8) }), { version: "9.9.9" });
  const each = bytes(files) / items.length;
  t.diagnostic(`${Math.round(each)} B shipped an item (projection: ${PLANNED.bytesPerItem})`);
  assert.ok(Math.abs(each - PLANNED.bytesPerItem) / PLANNED.bytesPerItem <= 0.1, `${Math.round(each)} B an item: measure again and update the projection`);
});
