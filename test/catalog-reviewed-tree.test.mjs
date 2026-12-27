// The tree as a release leaves it: every item and bundle reviewed and the release's lock files
// committed. The tests that read this repo's own catalog must still pass there, or the pull request
// of the released tree can never go green.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const TESTS = ["catalog-migration", "catalog-build-serve", "catalog-api-contract"].map((name) => path.join("test", `${name}.test.mjs`));

const edit = (file, change) => {
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  change(value);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

/** Writes what a build keeps in the repo, and -> the text of its lock. */
function rebuild(catalog) {
  const { committed } = buildCatalog(catalog);
  for (const [name, bytes] of committed) fs.writeFileSync(path.join(catalog, name), bytes);
  return committed.get("catalog.lock.json");
}

function releasedCopy(t, { from: source = REPO_ROOT, reviewed = "2030-01-02" } = {}) {
  const repo = tempDir(t, "reviewed-tree-");
  const skip = new Set([".git", "node_modules"]);
  fs.cpSync(source, repo, { recursive: true, filter: (from) => !skip.has(path.relative(source, from)) });
  fs.symlinkSync(path.join(REPO_ROOT, "node_modules"), path.join(repo, "node_modules"), "junction");
  const catalog = path.join(repo, "catalog");
  // A released repo already holds these; with them the edits below would need a version bump.
  for (const name of ["released.lock.json", "shipped-ids.lock"]) fs.rmSync(path.join(catalog, name), { force: true });
  const { items, bundles } = loadCatalog(catalog);
  for (const item of items) {
    edit(path.join(catalog, "items", item.meta.category, item.id, "meta.json"), (m) => {
      m.status = "accepted";
      m.provenance.reviewed_on = reviewed;
    });
  }
  for (const { id } of bundles) edit(path.join(catalog, "bundles", `${id}.json`), (b) => (b.status = "accepted"));
  // The lock files of a release, as the release check stages them.
  const lock = rebuild(catalog);
  fs.writeFileSync(path.join(catalog, "released.lock.json"), lock);
  const ids = [...items, ...bundles].map((x) => x.id).sort();
  fs.writeFileSync(path.join(catalog, "shipped-ids.lock"), `# ids\n${ids.join("\n")}\n`);
  return repo;
}

test("the tests that read the repo's own catalog pass on a reviewed and released tree", (t) => {
  const repo = releasedCopy(t);
  // A test process started by a test reports to it unless this is cleared.
  const env = outsideRunnerEnv({ home: tempDir(t, "reviewed-home-") });
  const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...TESTS], { cwd: repo, env, encoding: "utf8", timeout: 300_000 });
  assert.equal(r.status, 0, r.stdout.split("\n").filter((l) => /✖|CK-\d|Error/.test(l)).slice(0, 30).join("\n"));
  assert.match(r.stdout, /^ℹ fail 0$/m);
});

// The repo itself holds those lock files after a release, and the copy above must not start from them.
test("a tree that already holds a release's lock files can be released again", (t) => {
  const released = releasedCopy(t, { reviewed: "2030-01-01" });
  assert.doesNotThrow(() => releasedCopy(t, { from: released }));
});
