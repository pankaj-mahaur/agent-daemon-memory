// The migration and its bridge: every content pack item is a catalog item whose installed SKILL.md has the body,
// name and description the pack renderer gives it. An item that migration-exempt.json names as replaced has a
// better text of its own and leaves the bridge; the packs keep theirs. The bridge goes when the packs retire.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { migrate, packItems, replacedIn } from "../scripts/catalog-migrate-v1.mjs";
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

const replaced = replacedIn(CATALOG_DIR);
/** Two pack items to try it on. `rewritten` gives them the pack's text back when this catalog has replaced them. */
const [kept, other] = legacy.map((i) => i.id);

/** What of the installed SKILL.md is not the pack's. The catalog adds front-matter lines of its own. */
function differs(item, now) {
  return [
    ...(bodyOf(now) === bodyOf(item.rendered) ? [] : ["body"]),
    ...["name", "description"].filter((key) => lineOf(now, key) !== lineOf(item.rendered, key)),
  ];
}

for (const item of legacy.filter((i) => !Object.hasOwn(replaced, i.id))) {
  test(`bridge: ${item.id} renders the pack's body, name and description`, () => {
    assert.deepEqual(differs(item, rendered(item.id)), []);
  });
}

/** `held`: items off the pack text with no entry. `stale`: entries whose item still has the pack text. */
function bridge(dir) {
  const items = new Map(loadCatalog(dir).items.map((i) => [i.id, i]));
  const off = legacy.filter((i) => differs(i, renderSkillMd(items.get(i.id), { host: "claude-code", sha: itemSha(items.get(i.id)) })).length).map((i) => i.id);
  const named = Object.keys(replacedIn(dir));
  return { held: off.filter((id) => !named.includes(id)), stale: named.filter((id) => !off.includes(id)) };
}

test("every replaced entry is needed: its text is no longer the pack's", () => {
  assert.deepEqual(bridge(CATALOG_DIR), { held: [], stale: [] });
});

/** The lock files a release commits. The migration is from before any release. */
const RELEASE_FILES = ["released.lock.json", "shipped-ids.lock"];

/** A copy of catalog/ in which `ids` have a text of their own, and `named` are listed as replaced too. */
function rewritten(t, ids, named) {
  const dir = path.join(tempDir(t), "catalog");
  // Without the lock files: after a release an edit also needs a version bump, which is not the point here.
  fs.cpSync(CATALOG_DIR, dir, { recursive: true, filter: (from) => !RELEASE_FILES.includes(path.relative(CATALOG_DIR, from)) });
  const exempt = path.join(dir, "migration-exempt.json");
  const first = JSON.parse(fs.readFileSync(exempt, "utf8"));
  const back = [kept, other].filter((id) => Object.hasOwn(first.replaced ?? {}, id));
  if (back.length) {
    for (const id of back) {
      delete first.replaced[id];
      fs.rmSync(path.join(dir, "items", catalog.get(id).meta.category, id), { recursive: true });
    }
    fs.writeFileSync(exempt, JSON.stringify(first));
    const lineage = path.join(tempDir(t), "lineage.json");
    fs.writeFileSync(lineage, JSON.stringify(lineageMap()));
    migrate({ catalog: dir, lineage });
  }
  for (const id of ids) {
    const file = path.join(dir, "items", catalog.get(id).meta.category, id, "item.md");
    fs.appendFileSync(file, "\nA better last line.\n");
  }
  const was = JSON.parse(fs.readFileSync(exempt, "utf8"));
  for (const id of named) delete was.items[id];
  fs.writeFileSync(exempt, JSON.stringify({ ...was, replaced: { ...was.replaced, ...Object.fromEntries(named.map((id) => [id, { reason: "A better text." }])) } }));
  return dir;
}

test("only an item listed as replaced may leave the pack text", (t) => {
  assert.deepEqual(bridge(rewritten(t, [kept, other], [])), { held: [kept, other], stale: [] });
  assert.deepEqual(bridge(rewritten(t, [kept, other], [kept])), { held: [other], stale: [] });
  assert.deepEqual(bridge(rewritten(t, [], [kept])), { held: [], stale: [kept] });
});

test("running the migration again leaves a replaced item and its entry alone", (t) => {
  const dir = rewritten(t, [kept], [kept]);
  const listed = replacedIn(dir);
  const file = path.join(dir, "items", catalog.get(kept).meta.category, kept, "item.md");
  const before = fs.readFileSync(file, "utf8");
  const lineage = path.join(tempDir(t), "lineage.json");
  fs.writeFileSync(lineage, JSON.stringify(lineageMap()));
  migrate({ catalog: dir, lineage });
  assert.equal(fs.readFileSync(file, "utf8"), before);
  const now = JSON.parse(fs.readFileSync(path.join(dir, "migration-exempt.json"), "utf8"));
  assert.deepEqual(now.replaced, listed);
  assert.equal(now.items[kept], undefined);
});

test("the 7 mode presets carry the work-mode section as plain text, as it was when they were moved", () => {
  assert.deepEqual(legacy.map((i) => i.id).filter((id) => MODE_PRESETS.includes(id)), MODE_SEVEN);
  for (const id of MODE_SEVEN) {
    // (the items are signed: their block is the text of the version that moved them, and the live presets' block has changed since)
    const block = /\n(## Work mode \(read first\)\n[\s\S]*?)(?=\n## )/.exec(catalog.get(id).itemMd)?.[1];
    assert.ok(block, id);
    assert.ok(bodyOf(rendered(id)).includes("## Work mode (read first)"), id);
    assert.ok(!catalog.get(id).itemMd.includes("${"), `${id} holds a template construct`);
  }
});

/** The lineage map the committed items imply; the real one is private. */
const lineageMap = () => ({ schema: 1, items: Object.fromEntries(legacy.map((i) => [i.id, catalog.get(i.id).meta.provenance.lineage])) });

/** The pack's items the migration still writes: every one that is not replaced. */
const migrated = new Set(legacy.map((i) => i.id).filter((id) => !Object.hasOwn(replaced, id)));
/** Whether a path under catalog/ belongs to an item, and whether the migration writes that item. */
const itemFile = (rel) => rel.split(path.sep)[0] === "items" && rel.split(path.sep).length > 2;
const writes = (rel) => itemFile(rel) && migrated.has(rel.split(path.sep)[2]);

/** A copy of catalog/ without the items the migration writes, their waivers and the release's lock files. */
function emptied(t) {
  const dir = path.join(tempDir(t), "catalog");
  const left = (rel) => !["migration-exempt.json", ...RELEASE_FILES].includes(rel) && !(rel.split(path.sep).length === 3 && writes(rel));
  fs.cpSync(CATALOG_DIR, dir, { recursive: true, filter: (from) => left(path.relative(CATALOG_DIR, from)) });
  fs.writeFileSync(path.join(dir, "migration-exempt.json"), JSON.stringify({ schema: 1, items: {}, replaced }));
  return dir;
}

test("running the migration again gives the committed items and waivers, apart from what search was tuned with", (t) => {
  const dir = emptied(t);
  const lineage = path.join(tempDir(t), "lineage.json");
  fs.writeFileSync(lineage, JSON.stringify(lineageMap()));
  migrate({ catalog: dir, lineage });
  // Only what the migration writes: it writes no trigger sets, and no item of its own is in the pack.
  const files = (root) => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name)))
    .filter((f) => !f.split(path.sep).includes("evals") && (!itemFile(f) || writes(f))).sort();
  // The lock and the index follow the items' metadata.
  const committed = files(CATALOG_DIR).filter((f) => !RELEASE_FILES.includes(f));
  assert.deepEqual(files(dir), committed);
  const text = (root, file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
  for (const file of committed) {
    if (["catalog.lock.json", "INDEX.md"].includes(file)) continue;
    if (file === "migration-exempt.json") {
      // It only shrinks: the trigger sets written since the move ended the need to waive their absence.
      const rows = Object.entries(JSON.parse(text(dir, file)).items)
        .map(([id, row]) => [id, { ...row, rules: row.rules.filter((r) => r !== "CK-88") }])
        .filter(([id, row]) => row.rules.length && !Object.hasOwn(replaced, id));
      assert.deepEqual(JSON.parse(text(CATALOG_DIR, file)), { schema: 1, items: Object.fromEntries(rows), replaced });
      continue;
    }
    if (path.basename(file) !== "meta.json") {
      assert.equal(text(dir, file), text(CATALOG_DIR, file), file);
      continue;
    }
    const [moved, now] = [dir, CATALOG_DIR].map((root) => JSON.parse(text(root, file)));
    // Keywords, further use_when lines and the case count came after the move, and a review later sets
    // the status and its date; the rest is unchanged.
    assert.deepEqual(now.use_when.slice(0, moved.use_when.length), moved.use_when, file);
    const { keywords, ...kept } = now;
    const { reviewed_on, ...provenance } = now.provenance;
    assert.deepEqual({ ...kept, status: moved.status, provenance, use_when: moved.use_when, eval: { ...now.eval, cases: moved.eval.cases } }, moved, file);
  }
});

test("an item with no lineage ids stops the migration before anything is written", (t) => {
  const dir = emptied(t);
  const map = lineageMap();
  delete map.items.recon;
  const lineage = path.join(tempDir(t), "lineage.json");
  fs.writeFileSync(lineage, JSON.stringify(map));
  assert.throws(() => migrate({ catalog: dir, lineage }), /nothing written:\n {2}recon: no lineage ids/);
  const written = legacy.filter((i) => !Object.hasOwn(replaced, i.id) && fs.existsSync(path.join(dir, "items", catalog.get(i.id).meta.category, i.id)));
  assert.deepEqual(written, []);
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
