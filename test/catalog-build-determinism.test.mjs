// buildCatalog: same sources, same bytes; the shipped file set; the rendered SKILL.md layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { buildCatalog, packageVersion } from "../src/catalog/build/build.mjs";
import { itemSha, treeSha } from "../src/catalog/build/lock.mjs";
import { renderSkillMd, resolveTokens } from "../src/catalog/build/render.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { parseFrontmatter } from "../src/flows/sources.mjs";
import { build as buildMemoryPackage } from "../scripts/build-memory-package.mjs";
import { build as buildHostPackages } from "../scripts/build-host-packages.mjs";
import { catalogProblems, findTrees } from "../scripts/validate-built-trees.mjs";
import { PRODUCT } from "../src/product.mjs";
import { CATALOG_DIR, REPO_ROOT, makeBundle, makeItem, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";

const VERSION = "9.9.9";
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const text = (built, name) => {
  const bytes = built.files.get(name);
  return (name.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8");
};
const json = (built, name) => JSON.parse(text(built, name));
const lines = (built, name) => text(built, name).split("\n").filter(Boolean).map((l) => JSON.parse(l));
const snapshot = (built) => [...built.files].map(([name, bytes]) => [name, sha256(bytes)]);

function sample() {
  const check = makeItem("orchard-check", {
    siblings: [{ id: "basket-loop", note: "use when the count is late" }],
    links: { pairs_with: ["basket-loop"] },
    needs: ["hooks", "shell"],
  }, { body: "# Orchard check\n\n## Steps\n\nRun <<item:basket-loop>>, then <<shipped:verify-change>>.\n\n```text\n<<item:basket-loop>>\n```" });
  check.refs = { "stack-node": "# Node\n\nRead when: the project runs on node.\n" };
  const loop = makeItem("basket-loop", { kind: "workflow", title: "Basket loop", category: "test", sub: "tdd-and-suites", siblings: [{ id: "orchard-check", note: "use when the count is wrong" }] }, { front: { "argument-hint": "the basket" } });
  const trap = makeItem("crate-traps", {
    kind: "learning", title: "Crate traps", description: undefined, use_when: undefined, not_for: undefined, parent: "orchard-check",
    provenance: { origin: "adapted", written: "fresh", license: "Apache-2.0", lineage: ["0a1b2c3d"], parents: 1, reviewed_on: "2026-12-20",
      upstream: [{ name: "Example Project", url: "https://example.invalid/p", commit: "a".repeat(40), license: "Apache-2.0", copyright: "Copyright Example Authors", modified: true }] },
  });
  return { items: [check, loop, trap], bundles: [makeBundle("orchard-set", ["orchard-check", "basket-loop"])], licenses: { "Apache-2.0": "Apache licence text.\n", MIT: "unused\n" } };
}

const build = (dir) => buildCatalog(dir, { version: VERSION });

test("the same sources give the same bytes, whatever the folder, line endings or write order", (t) => {
  const tree = sample();
  const a = build(writeCatalog(tempDir(t), tree));
  const crlf = structuredClone(tree);
  for (const item of crlf.items) item.md = `\uFEFF${item.md.replace(/\n/g, "\r\n")}`;
  crlf.items.reverse();
  const b = build(writeCatalog(tempDir(t), crlf));
  assert.deepEqual(snapshot(b), snapshot(a));
  assert.deepEqual(b.lock, a.lock);
  assert.deepEqual([...a.files.keys()], [...a.files.keys()].sort(), "files come out sorted");
});

test("the shipped file set, the manifest and the checksums", (t) => {
  const built = build(writeCatalog(tempDir(t), sample()));
  assert.deepEqual([...built.files.keys()], [
    "SHA256SUMS", "bundles.json", "catalog.json", "detect-rules.json", "notices/THIRD_PARTY_NOTICES.md", "notices/licenses/Apache-2.0.txt",
    "postings.json.gz", "relations.json", "renames.json", "rows.jsonl", "shards/debug.jsonl.gz", "shards/test.jsonl.gz", "shipped-names.json",
    "synonyms.json", "taxonomy.json", "vocab.json",
  ]);
  const manifest = json(built, "catalog.json");
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.catalogVersion, VERSION);
  assert.equal(manifest.builtFrom, built.lock.tree_sha);
  assert.deepEqual(manifest.counts, { items: 3, bundles: 1, kind: { learning: 1, skill: 1, workflow: 1 }, tier: { curated: 3 }, status: { accepted: 3 } });
  const listed = [...built.files.keys()].filter((n) => n !== "catalog.json" && n !== "SHA256SUMS");
  assert.deepEqual(Object.keys(manifest.files), listed);
  for (const [name, sha] of Object.entries(manifest.files)) assert.equal(sha, sha256(built.files.get(name)), name);
  // A packed file's header does not say which system wrote it.
  for (const name of listed.filter((n) => n.endsWith(".gz"))) assert.equal(built.files.get(name)[9], 255, name);
  const sums = text(built, "SHA256SUMS").trimEnd().split("\n").map((l) => l.split("  "));
  assert.deepEqual(sums.map(([, n]) => n), [...built.files.keys()].filter((n) => n !== "SHA256SUMS"));
  for (const [sha, name] of sums) assert.equal(sha, sha256(built.files.get(name)), name);
});

test("index cards, shard lines, postings and relations", (t) => {
  const dir = writeCatalog(tempDir(t), sample());
  const built = build(dir);
  const rows = lines(built, "rows.jsonl");
  assert.deepEqual(rows.map((r) => r.id), ["basket-loop", "crate-traps", "orchard-check"]);
  const [loop, trap, check] = rows;
  assert.equal(check.serve, "typed");
  assert.equal(check.cost, "typed");
  assert.equal(trap.serve, "attach");
  assert.equal(trap.cost, "reference");
  assert.equal(loop.kind, "workflow");
  assert.equal(check.sha, built.lock.items["orchard-check"].sha.slice(0, 12));
  assert.deepEqual(check.size.parts, ["stack-node"]);
  assert.ok(check.size.body > 0 && check.size.refs > 0);
  assert.equal(built.lock.items["orchard-check"].size, check.size.body + check.size.refs);
  assert.deepEqual(check.siblings, ["basket-loop"]);
  assert.equal(check.host_limited, true, "hooks are only partly there on one live host");
  assert.equal(loop.host_limited, undefined);
  assert.equal(trap.origin, "adapted");
  assert.equal(trap.license, "Apache-2.0");

  const shard = lines(built, "shards/debug.jsonl.gz");
  assert.deepEqual(shard.map((s) => s.id), ["crate-traps", "orchard-check"]);
  const line = shard[1];
  assert.deepEqual(Object.keys(line), ["body", "id", "meta", "refs"]);
  assert.match(line.body, /<<item:basket-loop>>/, "tokens stay unresolved in a shard");
  assert.equal("eval" in line.meta, false, "the eval bookkeeping is the source tree's own, and no hash covers it");
  // The served text can be checked against the lock from the shard alone.
  assert.equal(itemSha({ meta: line.meta, itemMd: line.body, refs: line.refs }), built.lock.items["orchard-check"].sha);
  assert.equal(built.lock.tree_sha, treeSha(built.lock.items));

  const postings = json(built, "postings.json.gz");
  assert.equal("df" in postings, false, "a term's item count is half its list");
  assert.deepEqual(postings.docs, rows.map((r) => r.id));
  assert.deepEqual(Object.keys(postings).sort(), ["docs", "examples", "lines", "schema", "terms", "unit"], "field lengths are already in the counts");
  for (const [term, list] of Object.entries(postings.terms)) {
    assert.equal(list.length % 2, 0, `${term}: flat pairs of doc and weighted count`);
    for (let i = 0; i < list.length; i += 2) assert.ok(list[i] >= 0 && list[i] < 3 && Number.isInteger(list[i + 1]) && list[i + 1] > 0, term);
  }
  assert.equal(postings.lines.length, rows.length);
  const names = Object.keys(postings.terms);
  for (const line of postings.lines) assert.ok(line.at(-1) === 0 && line.every((n) => Number.isInteger(n) && n >= 0 && n <= names.length), "words by number, each line closed by a 0");
  assert.ok(postings.terms.basket?.filter((_, i) => i % 2 === 0).includes(2));

  const relations = json(built, "relations.json").items;
  assert.deepEqual(relations["orchard-check"], { bundles: ["orchard-set"], children: ["crate-traps"], links: { pairs_with: ["basket-loop"] }, siblings: ["basket-loop"] });
  assert.equal(relations["crate-traps"].parent, "orchard-check");
  assert.deepEqual(json(built, "bundles.json").bundles.map((b) => b.id), ["orchard-set"]);
});

test("notices name each upstream and carry only the licences in use", (t) => {
  const built = build(writeCatalog(tempDir(t), sample()));
  const notices = text(built, "notices/THIRD_PARTY_NOTICES.md");
  assert.match(notices, /Example Project/);
  assert.match(notices, /Copyright Example Authors/);
  assert.match(notices, /crate-traps/);
  assert.equal(text(built, "notices/licenses/Apache-2.0.txt"), "Apache licence text.\n");
  const missing = sample();
  delete missing.licenses["Apache-2.0"];
  assert.throws(() => build(writeCatalog(tempDir(t), missing)), /licenses\/Apache-2.0\.txt/);
});

test("the installed SKILL.md layout: version and catalog metadata, host keys last", (t) => {
  const tree = loadCatalog(writeCatalog(tempDir(t), sample()));
  const item = tree.items.find((i) => i.id === "orchard-check");
  const refForItem = (id) => `catalog_get ${id}`;
  const out = renderSkillMd(item, { host: "claude-code", sha: "c3f1a9e0b2d4ffff", refForItem });
  assert.equal(out.split("\n---\n")[0], [
    "---",
    "name: orchard-check",
    `description: ${JSON.stringify(item.meta.description)}`,
    "license: MIT",
    "version: 1",
    "metadata:",
    '  catalog-id: "orchard-check"',
    '  catalog-version: "1"',
    '  catalog-sha: "c3f1a9e0b2d4"',
    "disable-model-invocation: true",
  ].join("\n"));
  assert.match(out, /Run catalog_get basket-loop, then \/verify-change\./);
  assert.match(out, /```text\n<<item:basket-loop>>\n```/, "nothing is resolved inside a fence");
  assert.ok(out.endsWith("```\n"));
  const loop = tree.items.find((i) => i.id === "basket-loop");
  assert.equal(parseFrontmatterHead(renderSkillMd(loop, { host: "claude-code", sha: "0".repeat(64), refForItem })), "the basket");
  const listed = { ...item, meta: { ...item.meta, delivery: "listed", paths: ["**/*.tsx"] } };
  const shown = renderSkillMd(listed, { host: "claude-code", sha: "0".repeat(64), refForItem });
  assert.doesNotMatch(shown, /disable-model-invocation/);
  assert.match(shown, /\npaths: \["\*\*\/\*\.tsx"\]\n/);
  assert.throws(() => resolveTokens("<<item:nobody>>", { item: () => undefined }), /nobody/);
});

// The metadata block is nested, which the flows front-matter reader does not read: drop it first.
function parseFrontmatterHead(md) {
  return parseFrontmatter(md.replace(/\nmetadata:\n( {2}.*\n)+/, "\n")).front["argument-hint"];
}

test("a broken tree writes nothing and says every reason", (t) => {
  const tree = sample();
  tree.items[0].meta.surprise = 1;
  tree.items[1].md = tree.items[1].md.replace("name: basket-loop", "name: other-name");
  tree.items.push(makeItem("ghost-link", { links: { next: ["nobody"] } }));
  tree.items.push(makeItem("lost-item", { sub: "no-such-sub" }));
  tree.items.push(makeItem("lost-token", {}, { body: "Run <<shipped:nothing-here>>." }));
  assert.throws(() => build(writeCatalog(tempDir(t), tree)), (e) => {
    assert.deepEqual([...new Set(e.findings.map((f) => f.rule))].sort(), ["CK-10", "CK-20", "CK-31", "CK-50", "CK-51"]);
    return true;
  });
});

test("a token in a reference file must resolve too", (t) => {
  const item = makeItem("orchard-check");
  item.refs = { extra: "# Extra\n\nRead when: always.\n\nSee <<item:nobody>>.\n" };
  assert.throws(() => build(writeCatalog(tempDir(t), { items: [item] })), /references\/extra\.md: <<item:nobody>> does not resolve/);
});

test("an id, its folder and its category agree, and ids are unique", (t) => {
  const twin = makeItem("orchard-check", { category: "test", sub: "tdd-and-suites" });
  assert.throws(() => build(writeCatalog(tempDir(t), { items: [makeItem("orchard-check"), twin] })), /orchard-check is used twice/);
  const moved = makeItem("orchard-check");
  const dir = writeCatalog(tempDir(t), {});
  fs.mkdirSync(path.join(dir, "items", "test", "orchard-check"), { recursive: true });
  fs.writeFileSync(path.join(dir, "items", "test", "orchard-check", "meta.json"), JSON.stringify(moved.meta));
  fs.writeFileSync(path.join(dir, "items", "test", "orchard-check", "item.md"), moved.md);
  assert.throws(() => build(dir), /category folder/);
});

test("an empty catalog builds, and the script writes it out", (t) => {
  const built = build(writeCatalog(tempDir(t), {}));
  assert.equal(json(built, "catalog.json").counts.items, 0);
  assert.equal(text(built, "rows.jsonl"), "");
  const out = tempDir(t);
  const run = spawnSync(process.execPath, ["scripts/build-catalog.mjs", "--out", out], { cwd: REPO_ROOT, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const real = buildCatalog(CATALOG_DIR);
  for (const [name, bytes] of real.files) assert.deepEqual(fs.readFileSync(path.join(out, name)), bytes, name);
});

test("the committed generated files of catalog/ equal a rebuild (run scripts/build-catalog.mjs)", () => {
  const run = spawnSync(process.execPath, ["scripts/build-catalog.mjs", "--check"], { cwd: REPO_ROOT, encoding: "utf8" });
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(CATALOG_DIR, "catalog.lock.json"), "utf8")).catalog_version, packageVersion());
});

test("the npm dist and both plugin copies carry the same catalog bytes", (t) => {
  const pkg = tempDir(t);
  buildMemoryPackage({ out: pkg });
  const out = path.join(tempDir(t), "hosts");
  buildHostPackages({ out, targets: ["claude-code", "product-repo"] });
  const plugins = findTrees(out).plugins.filter((p) => path.basename(p) === PRODUCT.plugin);
  assert.equal(plugins.length, 2);
  const built = buildCatalog(CATALOG_DIR).files;
  assert.ok(built.has("SHA256SUMS") && built.has("shards/ship.jsonl.gz"));
  for (const dir of plugins) assert.deepEqual(catalogProblems(dir, built), [], dir);
  // The npm package alone also carries the shared project trees, in catalog/contract/.
  const extra = catalogProblems(path.join(pkg, "dist"), built);
  assert.deepEqual(extra.filter((line) => !line.startsWith("catalog/contract/")), [], "npm dist");
  fs.appendFileSync(path.join(plugins[0], "catalog", "rows.jsonl"), " ");
  fs.writeFileSync(path.join(plugins[0], "catalog", "extra.json"), "{}\n");
  assert.deepEqual(catalogProblems(plugins[0], built), ["catalog/extra.json differs from the build", "catalog/rows.jsonl differs from the build"]);
});

// Catalog files are linted (CK-04) and compared byte for byte, so a checkout with autocrlf must not rewrite them.
test("git checks out every catalog and catalog eval file with LF on every platform", () => {
  const files = [...fs.readdirSync(CATALOG_DIR, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(REPO_ROOT, path.join(e.parentPath, e.name)).split(path.sep).join("/")), "evals/catalog/thresholds.json"];
  const run = spawnSync("git", ["check-attr", "--stdin", "eol"], { cwd: REPO_ROOT, encoding: "utf8", input: files.join("\n") });
  assert.equal(run.status, 0, run.stderr || String(run.error));
  const rows = run.stdout.split("\n").filter(Boolean);
  assert.equal(rows.length, files.length);
  assert.deepEqual(rows.filter((r) => !r.endsWith(": eol: lf")), []);
});
