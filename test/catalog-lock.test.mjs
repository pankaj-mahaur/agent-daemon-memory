// The version lock: what changes the hash, and what a change since the last release must carry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { itemSha, treeSha } from "../src/catalog/build/lock.mjs";
import { makeItem, makeMeta, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";

const ITEM_MD = "---\nname: orchard-check\n---\n# Orchard check\n";
const hash = (over = {}, itemMd = ITEM_MD, refs = {}) => itemSha({ meta: makeMeta("orchard-check", over), itemMd, refs });

test("the hash ignores the volatile keys and key order, and sees everything else", () => {
  const base = hash();
  assert.match(base, /^[0-9a-f]{64}$/);
  for (const over of [{ version: 9 }, { changes: [] }, { checked: "2027-01-01" }, { eval: undefined }, { since: "4.0.0" }]) assert.equal(hash(over), base, Object.keys(over)[0]);
  assert.equal(itemSha({ meta: Object.fromEntries(Object.entries(makeMeta("orchard-check")).reverse()), itemMd: ITEM_MD, refs: {} }), base);
  assert.equal(hash({}, `\uFEFF${ITEM_MD.replace(/\n/g, "\r\n")}`), base);
  for (const changed of [hash({ tier: "core" }), hash({ status: "deprecated" }), hash({}, `${ITEM_MD}more\n`), hash({}, ITEM_MD, { extra: "x\n" })]) assert.notEqual(changed, base);
  assert.equal(treeSha({ b: { sha: "2" }, a: { sha: "1" } }), treeSha({ a: { sha: "1" }, b: { sha: "2" } }));
  assert.notEqual(treeSha({ a: { sha: "1" } }), treeSha({ a: { sha: "2" } }));
});

/** Build `items`, then build `next` against that lock as the released one. */
function release(t, items, next, { renames, version = "3.7.0" } = {}) {
  const released = buildCatalog(writeCatalog(tempDir(t), { items }), { version: "3.6.0" }).lock;
  const dir = writeCatalog(tempDir(t), { items: next, released, renames });
  return () => buildCatalog(dir, { version });
}
const findings = (run) => {
  try {
    run();
  } catch (e) {
    return (e.findings ?? [{ rule: "?", message: e.message }]).map((f) => `${f.rule} ${f.id} ${f.message}`);
  }
  return [];
};
const changes = (...v) => v.map((n) => ({ v: n, date: "2026-12-20", note: "[content] Change." }));
const item = (id = "orchard-check", over = {}, body) => makeItem(id, over, body ? { body } : {});

test("the lock holds version, sha and size per item", (t) => {
  const { lock } = buildCatalog(writeCatalog(tempDir(t), { items: [item()] }), { version: "3.6.0" });
  assert.deepEqual(Object.keys(lock), ["schema", "catalog_version", "tree_sha", "data_sha", "items", "bundles"]);
  assert.deepEqual(Object.keys(lock.items["orchard-check"]), ["version", "sha", "size"]);
  assert.equal(lock.items["orchard-check"].version, 1);
});

test("a changed sha without a version bump fails", (t) => {
  const changed = item("orchard-check", {}, "# Orchard check\n\nNew words.");
  assert.deepEqual(findings(release(t, [item()], [changed])), ["CK-83 orchard-check sha changed without a version bump (released version 1)"]);
  const bumped = item("orchard-check", { version: 2, changes: changes(1, 2) }, "# Orchard check\n\nNew words.");
  assert.deepEqual(findings(release(t, [item()], [bumped])), []);
});

test("an unchanged item keeps its version", (t) => {
  const bumped = item("orchard-check", { version: 2, changes: changes(1, 2) });
  assert.deepEqual(findings(release(t, [item()], [bumped])), ["CK-83 orchard-check version 2 differs from released 1 but the sha is the same"]);
});

test("a new id starts at version 1 in the current catalog version", (t) => {
  const fresh = item("basket-loop", { since: "3.7.0" });
  assert.deepEqual(findings(release(t, [item()], [item(), fresh])), []);
  const late = item("basket-loop", { since: "3.6.0", version: 2, changes: changes(2) });
  assert.deepEqual(findings(release(t, [item()], [item(), late])), [
    "CK-83 basket-loop a new item starts at version 1, not 2",
    "CK-83 basket-loop a new item has since 3.7.0, not 3.6.0",
  ]);
});

test("since is compared without the version's pre-release suffix", (t) => {
  const beta = { version: "3.6.0-beta.1" };
  const added = (since) => findings(release(t, [item()], [item(), item("basket-loop", { since })], beta));
  assert.deepEqual(added("3.6.0"), []);
  assert.deepEqual(added("3.7.0"), ["CK-83 basket-loop a new item has since 3.6.0, not 3.7.0"]);
  assert.deepEqual(added("3.5.1"), ["CK-83 basket-loop a new item has since 3.6.0, not 3.5.1"]);
});

test("a released id that is gone needs a line in renames.json", (t) => {
  const items = [item(), item("basket-loop")];
  assert.deepEqual(findings(release(t, items, [item()])), ["CK-89 basket-loop released id is gone and renames.json does not name it"]);
  const renames = { "basket-loop": { to: "orchard-check", since: "3.7.0", reason: "merged" } };
  assert.deepEqual(findings(release(t, items, [item()], { renames })), []);
});
