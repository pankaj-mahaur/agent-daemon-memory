// Credit: the notices and the credits page come from each item's provenance alone, name every source,
// and the committed copies are the bytes a build writes. Every source here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { buildNotices } from "../src/catalog/build/notices.mjs";
import { CATALOG_DIR } from "../testkit/catalog-tree.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const item = (id, origin, upstream) => ({ id, meta: { id, provenance: { origin, ...(upstream ? { upstream } : {}) } } });
const adapted = { name: "Orchard Kit", url: "https://example.invalid/kit", path: "walks/count.md", commit: "b".repeat(40), license: "MIT", copyright: "Copyright (c) Orchard Kit", modified: true };
const named = { name: "Basket | Tool", url: "https://example.invalid/basket", license: "unknown", modified: false, checked: "2026-12-01" };
const ITEMS = [item("own-walk", "own"), item("crate-count", "adapted", [adapted]), item("crate-weigh", "adapted", [adapted]), item("basket-card", "third-party", [named])];

test("a source text was adapted from: in the notices, its licence text, and the credits page", () => {
  const { text, credits, licenses, findings } = buildNotices(ITEMS, { MIT: "licence text\n" });
  assert.deepEqual(findings, []);
  assert.deepEqual(licenses, { MIT: "licence text\n" });
  assert.match(text, /## Orchard Kit\n\n- Source: https:\/\/example\.invalid\/kit \(walks\/count\.md\) at b{40}\n- Licence: MIT \(licenses\/MIT\.txt\)\n- Copyright \(c\) Orchard Kit\n- Used by: crate-count \(changed\), crate-weigh \(changed\)\n/);
  assert.match(credits, /## Adapted from\n\n\| Project \| Licence \| Source \| Items \|\n\|---\|---\|---\|---\|\n\| Orchard Kit \| MIT \| https:\/\/example\.invalid\/kit \(walks\/count\.md\) \| crate-count \(changed\), crate-weigh \(changed\) \|\n/);
  assert.match(credits, /\[third-party notices\]\(\.\.\/catalog\/THIRD_PARTY_NOTICES\.md\)/);
});

test("a tool a card only names: named in both, nothing copied, no licence text asked for", () => {
  const { text, credits, licenses, findings } = buildNotices([ITEMS[3]], {});
  assert.deepEqual([findings, licenses], [[], {}]);
  assert.match(text, /## Basket \| Tool\n\n- Named in: basket-card\n/);
  assert.match(credits, /## Tools named, nothing copied\n[\s\S]*\| Basket \\\| Tool \| unknown \| 2026-12-01 \| basket-card \|\n/);
  assert.doesNotMatch(credits, /Adapted from/);
});

test("a licence text that is missing is a finding under the item that needs it", () => {
  assert.deepEqual(buildNotices(ITEMS, {}).findings.map((f) => [f.rule, f.id]), [["CK-72", "crate-count"], ["CK-72", "crate-weigh"]]);
});

test("no source at all: both say so", () => {
  const { text, credits } = buildNotices([ITEMS[0]], {});
  assert.match(text, /No item names a third-party source\.\n$/);
  assert.match(credits, /No item names a third-party source\.\n$/);
});

test("the committed notices and credits page are the bytes a build writes, in any item order", () => {
  const built = buildCatalog(CATALOG_DIR);
  assert.equal(fs.readFileSync(path.join(CATALOG_DIR, "THIRD_PARTY_NOTICES.md"), "utf8"), built.committed.get("THIRD_PARTY_NOTICES.md").toString(), "run node scripts/build-catalog.mjs");
  assert.equal(fs.readFileSync(path.join(ROOT, "docs", "catalog-credits.md"), "utf8"), built.credits.toString(), "run node scripts/build-catalog.mjs");
  assert.deepEqual(buildNotices([...ITEMS].reverse(), { MIT: "x" }).text.split("\n").filter((l) => l.startsWith("## ")), buildNotices(ITEMS, { MIT: "x" }).text.split("\n").filter((l) => l.startsWith("## ")));
});
