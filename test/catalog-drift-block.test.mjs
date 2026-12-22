// The `catalog-drift` block of the wrap-up brief: what it says, its caps, and that it still fits when
// the map's and skill evolution's blocks are full. Invented items, temp homes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { driftBlock, DRIFT_MAX } from "../src/catalog/runtime/drift.mjs";
import { applyInstall } from "../src/catalog/runtime/install.mjs";
import { installContext } from "../src/catalog/runtime/installed.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { applyUpdate } from "../src/catalog/runtime/update.mjs";
import { packageVersion } from "../src/catalog/build/build.mjs";
import { BLOCKS_TOTAL_MAX, collectBriefBlocks } from "../src/packs/brief-blocks.mjs";
import { fromPacks } from "../src/packs/registry.mjs";
import { dataFor, everyKind, read, skillItem, world } from "../testkit/catalog-install.mjs";
import { pluginRoot } from "../testkit/catalog-serve.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";

const version = packageVersion();
const IDS = ["orchard-check", "orchard-walk", "orchard-preset"];

/** A plugin whose catalog is this invented data, installed from, then moved one version on. */
async function drifted(t) {
  const w = world(t);
  const plugin = pluginRoot(t);
  const env = { ...w.env, CLAUDE_PLUGIN_ROOT: plugin };
  const put = (items) => {
    fs.rmSync(path.join(plugin, "catalog"), { recursive: true, force: true });
    dataFor(t, items, { version, out: path.join(plugin, "catalog"), bundles: [] });
    return installContext({ index: openCatalog({ env }), cwd: w.project, env });
  };
  await applyInstall(put(everyKind()), { ids: IDS });
  const newer = () => put(everyKind({
    "orchard-check": skillItem("orchard-check", { v: 2, text: "Count twice.", links: { requires: ["crate-rule"] }, changes: [{ v: 2, date: "2026-12-21", note: "[content] Twice." }] }),
  }));
  return { ...w, env, newer };
}

test("nothing drifted, no block", async (t) => {
  const w = await drifted(t);
  assert.equal(driftBlock({ cwd: w.project, env: w.env }), null);
});

test("behind, then waiting for a merge, within 400 characters and a short title", async (t) => {
  const w = await drifted(t);
  const ctx = w.newer();
  const behind = driftBlock({ cwd: w.project, env: w.env });
  assert.equal(behind.title, "Catalog drift");
  assert.ok(behind.title.length <= 20);
  assert.equal(behind.text, "Catalog installs to look at (the user runs catalog update):\nbehind: orchard-check v1->v2");

  const skill = path.join(w.project, ".claude", "skills", "orchard-check", "SKILL.md");
  fs.writeFileSync(skill, `${read(skill)}My own step.\n`);
  await applyUpdate(ctx);
  const waiting = driftBlock({ cwd: w.project, env: w.env });
  assert.match(waiting.text, /merge waiting: orchard-check v2, ~\/\.agent-daemon\/memory\/catalog-pending\/[A-Za-z0-9._-]+\/orchard-check-v2\.claude-code\.md/);
  assert.ok(waiting.text.length <= DRIFT_MAX, waiting.text);
});

test("with the map and evolution blocks full, the catalog block still shows", async (t) => {
  const w = await drifted(t);
  w.newer();
  const rows = fromPacks("briefBlocks");
  assert.deepEqual(rows.map((r) => r.pack).sort(), ["catalog", "evolve", "map"]);
  const full = rows.map((r) => (r.pack === "catalog" ? r : { pack: r.pack, item: { ...r.item, run: async () => ({ title: r.item.title, text: "x".repeat(r.item.max) }) } }));
  const got = await collectBriefBlocks({ cwd: w.project, env: w.env }, full);
  assert.deepEqual(got.map((b) => b.pack).sort(), ["catalog", "evolve", "map"]);
  assert.ok(got.reduce((n, b) => n + b.title.length + b.text.length, 0) <= BLOCKS_TOTAL_MAX);
  const mine = got.find((b) => b.pack === "catalog");
  assert.ok(mine.text.length <= 400 && mine.title.length <= 20);
  assert.match(mine.text, /behind: orchard-check/);
});

test("a long list is counted, not cut, and packs off means no block", async (t) => {
  const w = world(t);
  const many = Array.from({ length: 14 }, (_, i) => skillItem(`orchard-check-number-${String(i).padStart(2, "0")}`, { category: "discover", sub: i % 2 ? "research" : "orient" }));
  const plugin = pluginRoot(t);
  const env = { ...w.env, CLAUDE_PLUGIN_ROOT: plugin };
  const put = (items) => {
    fs.rmSync(path.join(plugin, "catalog"), { recursive: true, force: true });
    dataFor(t, [...everyKind(), ...items], { version, out: path.join(plugin, "catalog"), bundles: [] });
    return installContext({ index: openCatalog({ env }), cwd: w.project, env });
  };
  await applyInstall(put(many), { ids: many.map((i) => i.meta.id) });
  put(many.map((i) => skillItem(i.meta.id, { v: 2, text: "Again.", category: i.meta.category, sub: i.meta.sub, changes: [{ v: 2, date: "2026-12-21", note: "[content] Again." }] })));
  const block = driftBlock({ cwd: w.project, env });
  assert.ok(block.text.length <= DRIFT_MAX, String(block.text.length));
  const [, listedLine, rest] = block.text.split("\n");
  assert.match(listedLine, /^behind: orchard-check-number-00 v1->v2, orchard-check-number-01 v1->v2/);
  const shown = listedLine.split(", ").length;
  assert.equal(rest, `(+${many.length - shown} more)`);
  writeSealedPackSettings(w.root, { "packs.enabled": "off" });
  assert.equal(driftBlock({ cwd: w.project, env }), null);
});
