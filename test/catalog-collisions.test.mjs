// The collision lint: two items a model would confuse fail the catalog check unless the author says
// how they differ. Items and words are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { checkCatalog } from "../src/catalog/build/lint.mjs";
import { scanText } from "../scripts/check-flows-personal.mjs";
import { REPO_ROOT, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";
import { evalItem } from "../testkit/catalog-eval.mjs";

const collide = (t, items) => checkCatalog(writeCatalog(tempDir(t), { items }), { scanText, today: "2026-12-22", version: "9.9.9" })
  .findings.filter((f) => f.rule === "CK-90")
  .map((f) => `${f.severity} ${f.id}: ${f.message}`);

const SHARED = "crate weights drift across the orchard scale before harvest";
const APART = "barrel stickers peel inside the cold cellar overnight";
const sibling = (id) => ({ siblings: [{ id, note: "One reads the scale, the other the sticker." }] });

/** Two items whose descriptions are given; their retrieval words and bodies differ. */
const pair = (t, a, b, over = [{}, {}]) => collide(t, [
  evalItem("apple-scale", "weights drift", { description: a, ...over[0] }, { body: "# One\n\nWeigh each crate twice on a level floor." }),
  evalItem("pear-label", "stickers peel", { description: b, ...over[1] }, { body: "# Two\n\nDry every barrel rim before gluing paper." }),
]);

// Five of nine words shared: over the sibling line, under the merge line.
const LONG = "crate weights drift orchard scale harvest morning ledger ladder";
const HALF = "crate weights drift orchard scale barrel sticker cellar glue";

const d = (n) => `${SHARED.split(" ").slice(0, n).join(" ")} ${APART.split(" ").slice(0, 10 - n).join(" ")}`;

test("unlike descriptions pass", (t) => {
  assert.deepEqual(pair(t, SHARED, APART), []);
});

test("same category, half the description shared: siblings must be declared", (t) => {
  assert.match(pair(t, LONG, HALF).join("\n"), /fail .*declare them siblings/);
  assert.deepEqual(pair(t, LONG, HALF, [sibling("pear-label"), sibling("apple-scale")]), []);
});

test("same category at 0.70 fails even when declared; across categories it warns", (t) => {
  assert.match(pair(t, SHARED, d(8), [sibling("pear-label"), sibling("apple-scale")]).join("\n"), /fail .*rewrite one or merge/);
  assert.match(pair(t, SHARED, d(8), [{}, { category: "review", sub: "diff" }]).join("\n"), /warn .*across categories/);
});

/** Unlike descriptions, but the same trigger words and the same body keywords. */
const near = (t, over = [{}, {}], uses = [SHARED, SHARED]) => collide(t, ["apple-scale", "pear-label"].map((id, i) =>
  evalItem(id, uses[i], { description: i ? `Invented shed steps: ${uses[i]}.` : `${uses[i]} in the barn.`, ...over[i] }, { body: "# Steps\n\nScale scale crate crate orchard harvest weights." })));

test("the wrap-up overlap score stops an undeclared pair the descriptions do not show", (t) => {
  const found = collide(t, [
    evalItem("apple-scale", SHARED, { description: "Crate weights drift in one barn." }, { body: "# Steps\n\nScale scale crate crate orchard harvest weights." }),
    evalItem("pear-label", SHARED, { description: "Orchard scale numbers wander." }, { body: "# Steps\n\nScale scale crate crate orchard harvest weights." }),
  ]);
  assert.match(found.join("\n"), /fail apple-scale: overlap score [01]\.\d\d with pear-label/);
});

test("a declared pair passes the overlap score, but one that close is asked to merge", (t) => {
  const declared = [sibling("pear-label"), sibling("apple-scale")];
  const found = near(t, declared, [SHARED, SHARED]).filter((f) => f.includes("overlap score"));
  assert.match(found.join("\n"), /warn .*merge them/);
  assert.ok(!found.some((f) => f.startsWith("fail")));
});

test("this catalog has no collision that is not waived", () => {
  const result = checkCatalog(path.join(REPO_ROOT, "catalog"), { scanText, today: "2026-12-22" });
  assert.deepEqual(result.findings.filter((f) => f.rule === "CK-90" && f.severity === "fail"), []);
});
