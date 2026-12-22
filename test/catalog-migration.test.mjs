// The migration and its bridge: every content pack item is a catalog item whose installed SKILL.md has the body,
// name and description the pack renderer gives it. The bridge goes when the packs retire.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { migrate, packItems } from "../scripts/catalog-migrate-v1.mjs";
import { scanText } from "../scripts/check-flows-personal.mjs";
import { flowsHits } from "../scripts/release-flows-check.mjs";
import { checkCatalog, LEGACY_36, WAIVABLE } from "../src/catalog/build/lint.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { itemSha } from "../src/catalog/build/lock.mjs";
import { renderSkillMd } from "../src/catalog/build/render.mjs";
import { MODE_PRESETS, packModeBlock } from "../src/flows/modes.mjs";
import { CATALOG_DIR, tempDir } from "../testkit/catalog-tree.mjs";

const legacy = packItems();
const catalog = new Map(loadCatalog(CATALOG_DIR).items.map((i) => [i.id, i]));
const rendered = (id) => renderSkillMd(catalog.get(id), { host: "claude-code", sha: itemSha(catalog.get(id)) });
const bodyOf = (text) => text.replace(/^---\n[\s\S]*?\n---\n/, "");
const lineOf = (text, key) => new RegExp(`^${key}: .*$`, "m").exec(text)?.[0];
const MODE_SEVEN = ["audit-sweep", "figma-page", "refactor", "server-change", "ship-it", "tidy", "ui-build"];

test("the catalog holds the 36 pack items of all six folders, under their shipped ids and kinds", () => {
  assert.equal(legacy.length, 36);
  assert.equal(new Set(legacy.map((i) => i.pack)).size, 6);
  assert.deepEqual(legacy.map((i) => i.id), [...LEGACY_36].sort());
  for (const item of legacy) assert.equal(catalog.get(item.id)?.meta.kind, item.kind, item.id);
});

for (const item of legacy) {
  test(`bridge: ${item.id} renders the pack's body, name and description`, () => {
    const now = rendered(item.id);
    assert.equal(bodyOf(now), bodyOf(item.rendered));
    // The catalog adds its own front-matter lines; these two must be the very same ones.
    for (const key of ["name", "description"]) assert.equal(lineOf(now, key), lineOf(item.rendered, key), key);
  });
}

test("the 7 mode presets carry the work-mode section as plain text, equal to packModeBlock", () => {
  assert.deepEqual(legacy.map((i) => i.id).filter((id) => MODE_PRESETS.includes(id)), MODE_SEVEN);
  for (const id of MODE_SEVEN) {
    const block = packModeBlock(id).replace(/\n+$/, "");
    assert.ok(block.includes("## Work mode (read first)"), id);
    assert.ok(catalog.get(id).itemMd.includes(`\n${block}\n`), `${id}: the frozen block differs from packModeBlock: run the migration again`);
    assert.ok(bodyOf(rendered(id)).includes(block), id);
    assert.ok(!catalog.get(id).itemMd.includes("${"), `${id} holds a template construct`);
  }
});

/** The lineage map the committed items imply; the real one is private. */
const lineageMap = () => ({ schema: 1, items: Object.fromEntries(legacy.map((i) => [i.id, catalog.get(i.id).meta.provenance.lineage])) });

/** A copy of catalog/ without the items and the waiver file. */
function emptied(t) {
  const dir = path.join(tempDir(t), "catalog");
  fs.cpSync(CATALOG_DIR, dir, { recursive: true, filter: (from) => !["items", "migration-exempt.json"].includes(path.relative(CATALOG_DIR, from)) });
  return dir;
}

test("running the migration again gives the committed items and waivers, byte for byte", (t) => {
  const dir = emptied(t);
  const lineage = path.join(tempDir(t), "lineage.json");
  fs.writeFileSync(lineage, JSON.stringify(lineageMap()));
  migrate({ catalog: dir, lineage });
  const files = (root) => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name))).sort();
  assert.deepEqual(files(dir), files(CATALOG_DIR));
  for (const file of files(dir)) assert.equal(fs.readFileSync(path.join(dir, file), "utf8"), fs.readFileSync(path.join(CATALOG_DIR, file), "utf8").replace(/\r\n/g, "\n"), file);
});

test("an item with no lineage ids stops the migration before anything is written", (t) => {
  const dir = emptied(t);
  const map = lineageMap();
  delete map.items.recon;
  const lineage = path.join(tempDir(t), "lineage.json");
  fs.writeFileSync(lineage, JSON.stringify(map));
  assert.throws(() => migrate({ catalog: dir, lineage }), /nothing written:\n {2}recon: no lineage ids/);
  assert.equal(fs.existsSync(path.join(dir, "items")), false);
});

// Only the listed rules can be waived; CK-117 is not one, so the typed recipes satisfy it.
test("check-catalog on the migrated tree fails nothing, and every waiver is needed", () => {
  const result = checkCatalog(CATALOG_DIR, { scanText, flowsHits });
  assert.deepEqual(result.findings.filter((f) => f.severity === "fail").map((f) => `${f.rule} ${f.id}`), []);

  const { items: rows } = JSON.parse(fs.readFileSync(path.join(CATALOG_DIR, "migration-exempt.json"), "utf8"));
  for (const [id, row] of Object.entries(rows)) {
    for (const rule of row.rules) {
      assert.ok(WAIVABLE.includes(rule), `${id} waives ${rule}`);
      assert.ok(result.findings.some((f) => f.waived && f.id === id && f.rule === rule), `${id}: the ${rule} waiver is not needed`);
    }
  }
});
