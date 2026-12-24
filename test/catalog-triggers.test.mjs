// Per-item trigger sets and the sibling-steal gate, on invented items and on the sets in this repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { loadEvalIndex } from "../src/catalog/build/eval/load.mjs";
import { search } from "../src/catalog/runtime/search.mjs";
import { goldRanks, runTriggers, splitOfCase, steals, triggerFindings } from "../src/catalog/build/eval/triggers.mjs";
import { makeBundle, REPO_ROOT, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";
import { ABOUT, evalItem } from "../testkit/catalog-eval.mjs";

const find = (n, q, over = {}) => ({ id: `f${n}`, q, expect: "find", style: "direct", ...over });
const not = (n, q, competitor, over = {}) => ({ id: `n${n}`, q, expect: "not", competitor, style: "near-miss", ...over });

/** Six cases, the fewest a curated item may hold: indexes 3 and 4 are the test split. */
const SIX = [
  find(1, "orchard scale shows drifting crate weights"),
  find(2, "crate weights keep moving on that orchard scale"),
  find(3, "the scale in the orchard gives a new crate weight each time"),
  find(4, "drifting weights whenever we load the orchard scale"),
  not(1, "stickers peel off every barrel down the cellar", "pear-label"),
  not(2, "wagon manifest and harvest invoices do not agree", "plum-ledger"),
];

function tree(t, { cases = SIX, over = {}, extra = [], about = ABOUT["apple-scale"], bundles } = {}) {
  const items = Object.entries(ABOUT).map(([id, words]) => evalItem(id, id === "apple-scale" ? about : words, id === "apple-scale" ? over : {}));
  items[0].trigger = { schema: 1, item: "apple-scale", cases };
  return writeCatalog(tempDir(t), { items: [...items, ...extra], bundles });
}

const findings = (dir, bank = []) => {
  const { items, bundles } = loadCatalog(dir);
  return triggerFindings(items, { bundles, bank }).filter((f) => f.id === "apple-scale").map((f) => `${f.id}: ${f.message}`).join("\n");
};

test("the order of the cases decides the split, three of train then two of test", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 9].map(splitOfCase), ["train", "train", "train", "test", "test", "train", "test", "test"]);
});

test("a trigger set is checked for shape, counts, leakage and repeats", (t) => {
  assert.equal(findings(tree(t)), "");
  const change = (edit, over) => {
    const cases = structuredClone(SIX);
    edit(cases);
    return findings(tree(t, { cases, over }));
  };
  assert.match(change((c) => c.splice(5)), /5 cases;.* needs 6 to 30/);
  assert.match(change((c) => c.push(...Array.from({ length: 25 }, (_, i) => find(10 + i, `the orchard crate number ${i} weighs wrong`)))), /31 cases/);
  assert.match(change((c) => (c[0].q = "run apple-scale on the drifting crate")), /holds the id apple-scale/);
  assert.match(change((c) => (c[0] = find(1, "invented steps for the apple shed", { style: "paraphrase" }))), /leaks the description/);
  assert.match(change((c) => (c[1].q = c[0].q)), /same query as/);
  assert.match(change((c) => (c[4].competitor = "no-such-item")), /competitor no-such-item/);
  assert.match(change(() => {}, { siblings: [{ id: "pear-label", note: "Scales here, stickers there." }] }), /competitor plum-ledger is not a declared sibling/);
  assert.match(change((c) => (c[4].style = c[5].style = "direct")), /near-miss/);
  assert.match(change((c) => ([c[3], c[5]] = [c[5], c[3]])), /test split/);
  assert.match(findings(tree(t), [{ id: "q0001", q: SIX[0].q }]), /also in the bank/);
});

test("a typed member of a bundle needs exactly twenty cases", (t) => {
  const dir = tree(t, { bundles: [makeBundle("orchard-set", ["apple-scale", "pear-label"])] });
  assert.match(findings(dir), /6 cases;.* needs 20 to 20/);
});

test("an item that loses its core words fails its test split and shows who took the query", (t) => {
  const good = loadEvalIndex(tree(t));
  const passed = runTriggers(good.index, good.tree.items);
  assert.deepEqual(passed.map((r) => [r.id, r.ok, r.passed, r.total]), [["apple-scale", true, 2, 2]]);

  const weak = loadEvalIndex(tree(t, { about: "general notes" }));
  const [result] = runTriggers(weak.index, weak.tree.items);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => f.case === "f4" && Array.isArray(f.top)));
});

test("an item that copies a neighbour's words is stopped, naming the neighbour's queries", (t) => {
  const before = loadEvalIndex(tree(t));
  const baseline = goldRanks(before.index, before.tree.items, []);
  assert.deepEqual(steals(baseline, baseline), []);

  // The same words, and the neighbour's trigger words as its own.
  const copy = evalItem("aaa-copy", ABOUT["apple-scale"], { title: "apple scale", keywords: ["orchard scale", "crate weights", "drifting", "apple scale"] }, { body: `# apple-scale\n\nPlain text of ${ABOUT["apple-scale"]}.` });
  const after = loadEvalIndex(tree(t, { cases: SIX.map((c) => (c.expect === "find" ? { ...c, rank_max: 1 } : c)), extra: [copy] }));
  const stolen = steals(goldRanks(after.index, after.tree.items, []), baseline);
  assert.ok(stolen.length, "nothing was reported");
  assert.ok(stolen.every((s) => s.from === "apple-scale" && s.by.includes("aaa-copy")));
  assert.ok(stolen.some((s) => s.query === "apple-scale/f1"));
});

test("every item of this catalog has a trigger set of twenty that passes its test split", () => {
  const { index, tree: loaded } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  const counts = loaded.items.map((i) => [i.id, i.trigger?.cases?.length ?? 0, i.meta.eval.cases]);
  assert.deepEqual(counts.filter(([, have, said]) => have !== 20 || said !== 20), []);
  assert.deepEqual(triggerFindings(loaded.items, { bundles: loaded.bundles, bank: [] }), []);
  const failed = runTriggers(index, loaded.items).filter((r) => !r.ok).map((r) => `${r.id} ${r.passed}/${r.total}`);
  assert.deepEqual(failed, []);
});

test("a deploy, messy code or a broken build does not bring up the security or the page item first", () => {
  const { index } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  const first = (query) => search(index, { query }).cards[0]?.id;
  assert.notEqual(first("zero downtime deploy"), "security-advisory-triage");
  assert.notEqual(first("my code looks ugly, clean it up"), "ui-build");
  assert.notEqual(first("the front end build is failing"), "ui-build");
});

test("a description weakened on its own fails the test split when it alone carries the words", (t) => {
  const described = (description) => loadEvalIndex(tree(t, { about: "general notes", over: { description } }));
  const whole = described(`Use when ${ABOUT["apple-scale"]}.`);
  assert.equal(runTriggers(whole.index, whole.tree.items)[0].ok, true);
  const weak = described("Use when general notes are wanted.");
  assert.equal(runTriggers(weak.index, weak.tree.items)[0].ok, false);
});
