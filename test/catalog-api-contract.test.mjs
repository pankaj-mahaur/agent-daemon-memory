// `memory.catalog` (docs/api.md): the golden of what a host app may read from the catalog. Names,
// arities and the keys of every answer are pinned; a change here needs an API_VERSION bump.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { API_VERSION, createMemory } from "../src/api/index.mjs";
import { packageVersion } from "../src/catalog/build/build.mjs";
import { loadIndex } from "../src/catalog/runtime/index.mjs";
import { relatedOf } from "../src/catalog/runtime/serve.mjs";
import { CATALOG_DIR, makeBundle, tempDir, writeFiles } from "../testkit/catalog-tree.mjs";
import { acceptedCopy, builtData, fillers, pluginRoot, wordItem } from "../testkit/catalog-serve.mjs";

const RULES = { schema: 1, rules: [{ tag: "nextjs", axis: "stack", any: [["dep", "next", 1]], implies: ["react"], excludes: [] }] };

const SURFACE = {
  apiVersion: 3,
  catalog: { detect: 0, recommend: 0, bundles: 0, search: 0, list: 0, plan: 0, status: 0, install: 0 },
  detect: ["field", "host", "monorepo", "stack"],
  recommend: ["bundles", "catalogVersion", "facts", "items", "listingCost", "schema", "treeSha"],
  recommendBundle: ["id", "members", "reason", "score"],
  recommendMember: ["delivery", "id", "kind", "optional", "why"],
  recommendItem: ["category", "delivery", "id", "kind", "reason"],
  bundle: ["budget", "detect", "fit", "form", "id", "members", "schema", "status", "summary", "tier", "title", "version"],
  search: ["cards", "facets", "status", "total"],
  card: ["category", "cost", "id", "kind", "not_for", "score", "siblings", "size", "stack", "status", "sub", "summary", "tier", "title", "version"],
  row: ["category", "delivery", "id", "kind", "siblings", "status", "sub", "summary", "tags", "tier", "title", "version"],
  plan: ["actions", "host", "lines", "listed", "manual", "onDemand", "optional", "refusals", "schema", "scope", "skips"],
  planAction: ["as", "files", "form", "id", "kind", "listed", "version"],
};

const keys = (o) => Object.keys(o).sort();

/** A memory whose catalog is invented data (named through the plugin folder), and a next.js project. */
function world(t) {
  const items = [wordItem("lamp-wick", { about: "a lamp wick smokes" }), wordItem("glass-cloud"), wordItem("lamp-draft", { status: "proposed", since: null }), ...fillers()];
  const bundles = [
    makeBundle("core-discipline", ["glass-cloud"], { detect: { weights: { web: 0.1 }, min: 0.6 } }),
    makeBundle("lamp-kit", ["lamp-wick", "lamp-draft"], { fit: { stack: ["nextjs"], field: [] }, detect: { weights: { nextjs: 0.7 }, min: 0.6 } }),
    makeBundle("lamp-new", ["lamp-wick"], { status: "proposed" }),
  ];
  const plugin = pluginRoot(t);
  builtData(t, items, { version: packageVersion(), out: path.join(plugin, "catalog"), bundles, files: { "detect-rules.json": RULES } });
  const home = tempDir(t);
  const cwd = tempDir(t);
  writeFiles(cwd, { "package.json": JSON.stringify({ dependencies: { next: "^16.0.0" } }) });
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  const root = path.join(home, ".agent-daemon");
  const memory = createMemory({ root, home, env: { HOME: home, USERPROFILE: home, AD_ROOT: root, CLAUDE_PLUGIN_ROOT: plugin } });
  return { memory, home, root, cwd };
}

test("the surface is one member with seven read functions and one gated write, and no new export", async (t) => {
  const { memory } = world(t);
  assert.equal(API_VERSION, SURFACE.apiVersion);
  assert.deepEqual(Object.fromEntries(Object.entries(memory.catalog).map(([name, fn]) => [name, fn.length])), SURFACE.catalog);
  assert.ok(Object.isFrozen(memory.catalog));
  assert.deepEqual(keys(await import("../src/api/index.mjs")), ["API_VERSION", "createMemory"]);
});

test("every answer keeps its keys, holds reviewed items only, and nothing is written into the project", async (t) => {
  const { memory, root, cwd } = world(t);
  const { catalog } = memory;

  const facts = await catalog.detect({ cwd });
  assert.deepEqual(keys(facts), SURFACE.detect);
  assert.deepEqual(facts.stack.map((s) => s.tag), ["nextjs", "react"]);

  const got = await catalog.recommend({ cwd });
  assert.deepEqual(keys(got), SURFACE.recommend);
  assert.deepEqual(keys(got.facts), SURFACE.detect);
  assert.equal(got.schema, 1);
  assert.equal(got.catalogVersion, packageVersion());
  assert.match(got.treeSha, /^[0-9a-f]{12,64}$/);
  assert.deepEqual(got.bundles.map((b) => b.id), ["core-discipline", "lamp-kit"]);
  assert.deepEqual(keys(got.bundles[1]), SURFACE.recommendBundle);
  assert.deepEqual(keys(got.bundles[1].members[0]), SURFACE.recommendMember);
  assert.deepEqual(got.bundles[1].members.map((m) => m.id), ["lamp-wick"]);
  assert.deepEqual(keys(got.items[0]), SURFACE.recommendItem);

  const bundles = await catalog.bundles();
  assert.deepEqual(bundles.map((b) => b.id), ["core-discipline", "lamp-kit"]);
  assert.deepEqual(keys(bundles[1]), SURFACE.bundle);
  assert.deepEqual(bundles[1].members.map((m) => m.id), ["lamp-wick"]);

  const found = await catalog.search({ query: "lamp wick smokes", cwd });
  assert.deepEqual(keys(found), SURFACE.search);
  assert.equal(found.status, "ok");
  assert.equal(found.cards[0].id, "lamp-wick");
  assert.deepEqual(keys(found.cards[0]), SURFACE.card);

  const rows = await catalog.list();
  assert.deepEqual(keys(rows[0]), SURFACE.row);
  assert.ok(rows.some((r) => r.id === "lamp-wick"));
  assert.ok(!rows.some((r) => r.id === "lamp-draft"));
  assert.deepEqual((await catalog.list({ category: "debug" })).map((r) => r.id), ["glass-cloud", "lamp-wick"]);
  assert.deepEqual(await catalog.list({ category: "no-such" }), []);

  assert.deepEqual(fs.readdirSync(cwd), ["package.json"]);
  assert.equal(fs.existsSync(root), false, "reading a project nothing knows yet leaves no state");
});

test("plan and status read; install is refused without the user's own terminal", async (t) => {
  const { memory, root, cwd } = world(t);
  const plan = await memory.catalog.plan({ cwd, ids: ["lamp-wick"] });
  assert.deepEqual(keys(plan), SURFACE.plan);
  assert.deepEqual(keys(plan.actions[0]), SURFACE.planAction);
  assert.deepEqual(plan.actions[0].files, ["lamp-wick/SKILL.md"]);
  assert.deepEqual(await memory.catalog.status({ cwd }), { installs: [] });
  await assert.rejects(memory.catalog.install({ cwd, ids: ["lamp-wick"], listed: false, host: "codex" }), (e) => e.code === "CATALOG_REFUSED" && /your own terminal[\s\S]*catalog install lamp-wick --host codex[\s\S]*Nothing changed; carry on without it\.$/.test(e.message));
  await assert.rejects(memory.catalog.install({ cwd, ids: ["lamp-draft"] }), { code: "CATALOG_REFUSED" });
  await assert.rejects(memory.catalog.install({ ids: ["lamp-wick"] }), /needs cwd/);
  await assert.rejects(memory.catalog.plan({ cwd, ids: "lamp-wick" }), TypeError);
  assert.deepEqual(fs.readdirSync(cwd), ["package.json"]);
  assert.equal(fs.existsSync(root), false);
});

test("an answer is the caller's own copy", async (t) => {
  const { memory } = world(t);
  const rows = await memory.catalog.list();
  rows[0].tags.stack.push("changed");
  const bundles = await memory.catalog.bundles();
  bundles[0].members.length = 0;
  assert.ok(!(await memory.catalog.list())[0].tags.stack.includes("changed"));
  assert.ok((await memory.catalog.bundles())[0].members.length > 0);
});

test("a project folder is required, and missing data says where it looked", async (t) => {
  const { memory, home, root } = world(t);
  await assert.rejects(memory.catalog.detect(), /needs cwd/);
  await assert.rejects(memory.catalog.recommend({}), /needs cwd/);
  await assert.rejects(memory.catalog.search({ query: "x".repeat(501) }), { name: "SearchInputError" });
  // No plugin folder named, and the repository itself holds only the source tree.
  const bare = createMemory({ root, home, env: { HOME: home, AD_ROOT: root } });
  if (!fs.existsSync(new URL("../dist/catalog/catalog.json", import.meta.url))) await assert.rejects(bare.catalog.list(), { name: "CatalogDataError" });
});

test("the shared project trees give their tags and bundles through the API, once the bundles are reviewed", async (t) => {
  const source = path.join(CATALOG_DIR, "bundles");
  const bundles = fs.readdirSync(source).map((name) => JSON.parse(fs.readFileSync(path.join(source, name), "utf8")));
  const plugin = pluginRoot(t);
  acceptedCopy(t, { ids: bundles.flatMap((b) => b.members.map((m) => m.id)), bundles: bundles.map((b) => b.id), version: packageVersion(), out: path.join(plugin, "catalog") });
  const home = tempDir(t);
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  const root = path.join(home, ".agent-daemon");
  const { catalog } = createMemory({ root, home, env: { HOME: home, USERPROFILE: home, AD_ROOT: root, CLAUDE_PLUGIN_ROOT: plugin } });

  const trees = new URL("./fixtures/catalog/detect/", import.meta.url);
  const names = fs.readdirSync(trees).sort();
  assert.ok(names.length >= 40, `${names.length} trees`);
  const tags = (list) => list.map((x) => x.tag).sort();
  for (const name of names) {
    const { files, expect } = JSON.parse(fs.readFileSync(new URL(name, trees), "utf8"));
    const cwd = tempDir(t);
    writeFiles(cwd, files);
    const got = await catalog.recommend({ cwd });
    assert.deepEqual(tags(got.facts.stack), [...expect.stack].sort(), name);
    assert.deepEqual(tags(got.facts.field), [...expect.field].sort(), name);
    assert.deepEqual(got.bundles.map((b) => b.id), expect.bundles, name);
  }
  assert.equal(fs.existsSync(root), false);
});

test("the relations of an item name reviewed bundles only", (t) => {
  const out = tempDir(t);
  builtData(t, [wordItem("lamp-wick", { about: "a lamp wick smokes" })], {
    version: packageVersion(),
    out,
    bundles: [makeBundle("lamp-kit", ["lamp-wick"]), makeBundle("lamp-new", ["lamp-wick"], { status: "proposed" })],
  });
  assert.deepEqual(relatedOf(loadIndex(out, { version: packageVersion() }), "lamp-wick").bundles, ["lamp-kit"]);
});
