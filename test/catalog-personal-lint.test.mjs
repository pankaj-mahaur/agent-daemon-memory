// The personal lint over the catalog: joined names, the data file types, the licence folder, the
// `catalog-` prefix and metadata keys. Each part is also broken in a copy of the script, and the
// copy must then miss what the real one finds. Every name here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import * as lint from "../scripts/check-flows-personal.mjs";
import { REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";

const SCRIPT = "scripts/check-flows-personal.mjs";
const TERM = "quince lantern";
const JOINED = ["see quince-lantern-site for it", "the quince_lantern folder", "call quinceLantern() first", "class QuinceLanternStore", "QUINCE-LANTERN"];

const put = (root, rel, text) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const terms = (mod, line, list = [TERM]) => mod.scanText("x.md", line, list).filter((h) => h.rule === "private-term").length;

/** A catalog folder with one hit in each file that must be read, and one in the licence folder. */
function fixture(t) {
  const root = path.join(tempDir(t), "catalog");
  put(root, "queries.jsonl", '{ "q": "open the quince-lantern board" }\n');
  put(root, "notes.txt", "the quince_lantern notes\n");
  put(root, "rows.tsv", "id\tQuinceLantern\n");
  put(root, "licenses/MIT.txt", "Copyright the quince-lantern authors\n");
  return root;
}
const readFiles = (mod, root) => mod.scanTree(root, { privateTerms: [TERM] }).map((h) => h.file).sort();

test("a private term hits inside hyphen, underscore and camelCase joined names, once per line", () => {
  for (const line of JOINED) assert.equal(terms(lint, line), 1, line);
  assert.equal(terms(lint, "the Quince Lantern step"), 1);
  assert.equal(terms(lint, "the acmeStore is up", ["acme"]), 1, "one word of a camel case name");
  assert.equal(terms(lint, "pre-acme-2 build", ["acme"]), 1);
  for (const line of ["a quince by the lantern", "a sequince lantern", "quincelanterned"]) assert.equal(terms(lint, line), 0, line);
});

test("a name of several words hits joined by nothing, a dot, a slash or in the plural", () => {
  const lines = ["zorbquell-app", "zorb.quell", "zorb/quell", "ZorbQuells", "two zorb quells", "see zorb-quell"];
  for (const term of ["Zorb Quell", "zorb-quell"]) for (const line of lines) assert.equal(terms(lint, line, [term]), 1, `${term} in ${line}`);
  for (const line of ["zorb-quell", "zorb.quell", "zorb/quell"]) assert.equal(terms(lint, line, ["zorbquell"]), 1, line);
  assert.equal(terms(lint, "a zorb and a quell", ["Zorb Quell"]), 0);
  // Too short to glue: "go to" would hit every goto.
  assert.equal(terms(lint, "a goto statement", ["go to"]), 0);
});

test("a short name of several words hits with a separator, and is never glued", () => {
  const lines = ["vo ki", "vo_ki_app", "the Vo-Ki site", "vo.ki", "vo/ki", "voKi()"];
  for (const term of ["Vo Ki", "vo-ki"]) for (const line of lines) assert.equal(terms(lint, line, [term]), 1, `${term} in ${line}`);
  for (const line of ["voki", "vo and ki", "devo-ki", "vo-kind"]) assert.equal(terms(lint, line, ["Vo Ki"]), 0, line);
});

test(".jsonl, .tsv and .txt are read, catalog/licenses/ is not", (t) => {
  const root = fixture(t);
  assert.deepEqual(readFiles(lint, root), ["notes.txt", "queries.jsonl", "rows.tsv"]);
  assert.deepEqual(lint.listFiles(root).filter((f) => f.includes("licenses")), []);
  assert.ok(lint.EXCLUDED.every(([, why]) => why.length > 20), "every skipped path says why");
  assert.ok(lint.scanText("a.jsonl", '{ "author": "someone" }').some((h) => h.rule === "personal-field"));
});

test("without --root the script reads flows/, catalog/ and evals/catalog/", () => {
  const rel = lint.SCAN_ROOTS.map((r) => path.relative(REPO_ROOT, r).split(path.sep).join("/"));
  assert.deepEqual(rel, ["flows", "catalog", "evals/catalog"]);
  const run = spawnSync(process.execPath, [path.join(REPO_ROOT, SCRIPT), "--json"], { encoding: "utf8", env: { ...process.env, AD_PRIVATE_DENYLIST: "" } });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.deepEqual(JSON.parse(run.stdout).roots, lint.SCAN_ROOTS);
});

test("the catalog- prefix is kept for the catalog's plugin skills", (t) => {
  const root = tempDir(t);
  put(root, "packs/p/skills/catalog-guide.md", "---\nname: catalog-guide\ndescription: d\n---\nbody\n");
  put(root, "packs/p/skills/catalogue.md", "---\nname: catalogue\ndescription: d\n---\nbody\n");
  assert.deepEqual(lint.reservedNameHits(root).map((h) => h.text), ["catalog-guide"]);
});

test("a personal key nested under metadata, plain or prefixed, fails", () => {
  for (const key of ["  author", "  catalog-origin", "  evolve_owner", "created-by"]) {
    const hits = lint.scanText("SKILL.md", `---\nname: a\nmetadata:\n${key}: someone\n---\nbody\n`);
    assert.ok(hits.some((h) => h.rule === "personal-field"), key);
  }
  assert.deepEqual(lint.scanText("SKILL.md", '---\nname: a\nmetadata:\n  catalog-id: "a"\n  evolve-date: 2026-01-01\n---\nbody\n'), []);
});

/** The script with pieces of text swapped ([from, to] pairs), in a copy of the two files it needs. */
async function mutant(t, ...swaps) {
  const root = tempDir(t);
  let source = fs.readFileSync(path.join(REPO_ROOT, SCRIPT), "utf8");
  for (const [from, to] of swaps) {
    assert.equal(source.split(from).length, 2, `anchor found once: ${from}`);
    source = source.replace(from, () => to);
  }
  put(root, SCRIPT, source);
  put(root, "src/catalog/build/reserved.mjs", fs.readFileSync(path.join(REPO_ROOT, "src/catalog/build/reserved.mjs"), "utf8"));
  return import(pathToFileURL(path.join(root, SCRIPT)).href);
}

const NO_JOINS = ['const JOINS = "[\\\\s._/-]*";', 'const JOINS = "\\\\s";'];
const OLD_BOUNDS = ["(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])", "(?<![\\\\w-])${esc(term)}(?![\\\\w-])"];

test("mutation: the old matcher, which counted - and _ as letters, misses the joined names", async (t) => {
  const old = await mutant(t, OLD_BOUNDS, NO_JOINS);
  assert.equal(terms(old, "pre-acme-2 build", ["acme"]), 0);
  assert.equal(terms(old, "the acme_orchard folder", ["acme"]), 0);
  assert.equal(terms(lint, "the acme_orchard folder", ["acme"]), 1);
});

test("mutation: without the camelCase split a camelCase name slips", async (t) => {
  const broken = await mutant(t, ['s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(', "s.replace("]);
  assert.equal(terms(broken, "the acmeStore is up", ["acme"]), 0);
});

test("mutation: without the joins a joined two-word term slips", async (t) => {
  const broken = await mutant(t, NO_JOINS);
  assert.equal(terms(broken, "see quince-lantern-site for it"), 0);
});

test("mutation: without the new file types, the licence skip or the prefix the fixtures go unnoticed", async (t) => {
  const narrow = await mutant(t, ['".js", ".jsonl", ".tsv", ".txt"]', '".js"]']);
  assert.deepEqual(readFiles(narrow, fixture(t)), []);
  const open = await mutant(t, ['["catalog/licenses", ', '["catalog/nothing", ']);
  assert.ok(readFiles(open, fixture(t)).includes("licenses/MIT.txt"));
  const unprefixed = await mutant(t, ["if (name.startsWith(RESERVED_PREFIX))", "if (false)"]);
  const root = tempDir(t);
  put(root, "packs/p/skills/catalog-guide.md", "---\nname: catalog-guide\ndescription: d\n---\nbody\n");
  assert.deepEqual(unprefixed.reservedNameHits(root), []);
});
