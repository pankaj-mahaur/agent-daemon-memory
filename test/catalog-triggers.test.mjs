// Per-item trigger sets and the sibling-steal gate, on invented items and on the sets in this repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { exampleQuestions } from "../src/catalog/build/cases.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { loadEvalIndex } from "../src/catalog/build/eval/load.mjs";
import { isPacked, unpack } from "../src/catalog/runtime/packed.mjs";
import { search } from "../src/catalog/runtime/search.mjs";
import { leavingOut } from "../src/catalog/build/index.mjs";
import { goldRanks, needlessExemptions, runTriggers, splitOfCase, steals, triggerFindings } from "../src/catalog/build/eval/triggers.mjs";
import { classOf } from "../src/catalog/build/lint-later.mjs";
import { SKILL_LIKE } from "../src/catalog/build/schema.mjs";
import { makeBundle, REPO_ROOT, tempDir, writeCatalog, writeFiles } from "../testkit/catalog-tree.mjs";
import { ABOUT, evalItem } from "../testkit/catalog-eval.mjs";

const find = (n, q, over = {}) => ({ id: `f${n}`, q, expect: "find", style: "direct", ...over });
const not = (n, q, competitor, over = {}) => ({ id: `n${n}`, q, expect: "not", competitor, style: "near-miss", ...over });

/** Nine cases, the fewest a curated set can pass the form check with: indexes 3, 4 and 8 are the test split, two finds and a not. */
const NINE = [
  find(1, "orchard scale shows drifting crate weights"),
  find(2, "crate weights keep moving on that orchard scale"),
  find(3, "the scale in the orchard gives a new crate weight each time"),
  find(4, "drifting weights whenever we load the orchard scale"),
  not(1, "stickers peel off every barrel down the cellar", "pear-label"),
  not(2, "wagon manifest and harvest invoices do not agree", "plum-ledger"),
  find(5, "our orchard scale lets the crate weights drift"),
  not(3, "picker rosters clash on the terraces again", "plum-ledger"),
  find(6, "every crate weight drifts on the scale by the orchard"),
];

function tree(t, { cases = NINE, over = {}, extra = [], about = ABOUT["apple-scale"], bundles } = {}) {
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
    const cases = structuredClone(NINE);
    edit(cases);
    return findings(tree(t, { cases, over }));
  };
  assert.match(change((c) => c.splice(5)), /5 cases;.* needs 6 to 30/);
  assert.match(change((c) => c.push(...Array.from({ length: 22 }, (_, i) => find(10 + i, `the orchard crate number ${i} weighs wrong`)))), /31 cases/);
  assert.match(change((c) => (c[0].q = "run apple-scale on the drifting crate")), /holds the id apple-scale/);
  assert.match(change((c) => (c[0] = find(1, "invented steps for the apple shed", { style: "paraphrase" }))), /leaks the description/);
  assert.match(change((c) => (c[1].q = c[0].q)), /same query as/);
  assert.match(change((c) => ([c[2].q, c[3].q] = ["the scale in the orchard shows us a new crate weight each time", "the scale in the orchard shows us a new crate weight each time again"])), /f4: all but the same query as an example question of apple-scale/);
  assert.match(change((c) => (c[4].competitor = "no-such-item")), /competitor no-such-item/);
  assert.match(change(() => {}, { siblings: [{ id: "pear-label", note: "Scales here, stickers there." }] }), /competitor plum-ledger is not a declared sibling/);
  assert.match(change((c) => (c[4].style = c[5].style = c[7].style = "direct")), /near-miss/);
  assert.match(change((c) => ([c[3], c[5]] = [c[5], c[3]])), /test split/);
  assert.match(findings(tree(t), [{ id: "q0001", q: NINE[0].q }]), /also in the bank/);
});

test("the form check asks a core or curated set for two find cases in the test split", (t) => {
  const six = NINE.slice(0, 6);
  const said = findings(tree(t, { cases: six }));
  assert.match(said, /two find cases and a not case/);
  assert.match(said, /add cases/);
  assert.match(said, /never reorder, because a train case has been seen by writers/);
  assert.equal(findings(tree(t, { cases: NINE })), "");
  assert.doesNotMatch(findings(tree(t, { cases: six, over: { tier: "experimental" } })), /test split/);
});

test("a typed member of a bundle needs exactly twenty cases", (t) => {
  const dir = tree(t, { bundles: [makeBundle("orchard-set", ["apple-scale", "pear-label"])] });
  assert.match(findings(dir), /9 cases;.* needs 20 to 20/);
});

const lost = (n) => find(n, ["kites tangle above the playground", "canoes leak beside the jetty", "a piano wants tuning before friday", "the bakery oven browns one side", "snow blocks the mountain railway", "a violin bow sheds its hair"][n - 1]);

/** NINE with train finds about other things: what the unseen cases find then comes from the item's own text. */
const APART = NINE.map((c, i) => (i % 5 < 3 && c.expect === "find" ? lost(i < 3 ? i + 1 : 4) : c));

test("an item that loses its core words fails its test split and shows who took the query", (t) => {
  const good = loadEvalIndex(tree(t, { cases: APART }));
  const passed = runTriggers(good.index, good.tree.items);
  assert.deepEqual(passed.map((r) => [r.id, r.passed, r.total]), [["apple-scale", 3, 3]]);

  const weak = loadEvalIndex(tree(t, { cases: APART, about: "general notes" }));
  const [result] = runTriggers(weak.index, weak.tree.items);
  assert.match(result.failed.join("; "), /test cases pass, under 75 percent of the test split/);
  assert.ok(result.failures.some((f) => f.case === "f4" && Array.isArray(f.top)));
});

const ran = (t, cases, over) => {
  const built = loadEvalIndex(tree(t, { cases, over }));
  return runTriggers(built.index, built.tree.items)[0];
};
const ALL_SHARE = /find cases pass over both splits, under 60 percent/;
const TEST_SHARE = /test cases pass, under 75 percent of the test split/;

test("a core or curated item also finds 60 percent of all its find cases, so not cases alone cannot carry it", (t) => {
  // every test case passes: two finds of the test split and a not; the four train finds find nothing
  const unfound = [lost(1), lost(2), lost(3), NINE[3], NINE[4], NINE[5], lost(4), NINE[7], NINE[8]];
  for (const tier of ["curated", "core"]) {
    const r = ran(t, unfound, { tier });
    assert.deepEqual([r.ok, r.passed, r.total, r.allFinds], [false, 3, 3, { passed: 2, total: 6 }]);
    assert.equal(r.failed.length, 1);
    assert.match(r.failed[0], ALL_SHARE);
  }
  const experimental = ran(t, unfound, { tier: "experimental" });
  assert.equal(experimental.ok, true, "report only");
  assert.match(experimental.failed.join(), ALL_SHARE);
});

test("exactly 60 percent of the finds is enough, and each failed rule is named on its own", (t) => {
  const enough = ran(t, [lost(1), lost(2), NINE[2], NINE[3], NINE[4], NINE[6]]);
  assert.deepEqual([enough.ok, enough.allFinds, enough.failed], [true, { passed: 3, total: 5 }, []]);

  const testOnly = ran(t, [...NINE.slice(0, 3), lost(1), ...NINE.slice(4, 8), lost(2)]);
  assert.deepEqual([testOnly.ok, testOnly.allFinds, testOnly.failed.length], [false, { passed: 4, total: 6 }, 1]);
  assert.match(testOnly.failed[0], TEST_SHARE);

  const both = ran(t, [lost(1), lost(2), lost(3), lost(4), NINE[4], NINE[5], lost(5), NINE[7], lost(6)]);
  assert.equal(both.failed.length, 2);
  assert.match(both.failed.join("; "), TEST_SHARE);
  assert.match(both.failed.join("; "), ALL_SHARE);
});

const postingsOf = (dir) => loadEvalIndex(dir).index.postings;

test("search indexes the find cases of the train split and nothing else of a set", (t) => {
  // One word of its own in each case, so a leak is seen word by word.
  const cases = NINE.map((c, i) => ({ ...c, q: `${c.q} zqmark${"abcdefghi"[i]}` }));
  const { terms } = postingsOf(tree(t, { cases }));
  const marks = Object.keys(terms).filter((w) => w.startsWith("zqmark"));
  const learned = cases.filter((c, i) => i % 5 < 3 && c.expect === "find");
  assert.deepEqual(marks.sort(), learned.map((c) => c.q.split(" ").at(-1)).sort());
  assert.deepEqual(exampleQuestions({ trigger: { cases } }), learned.map((c) => c.q));
  const all = Array.from({ length: 20 }, (_, i) => ({ q: `${i}`, expect: "find" }));
  assert.deepEqual(exampleQuestions({ trigger: { cases: all } }).map(Number), [0, 1, 2, 5, 6, 7, 10, 11, 12, 15, 16, 17]);
});

test("changing an unseen or a not case leaves the search data as it was, and so does having no set", (t) => {
  const before = postingsOf(tree(t));
  const swapped = NINE.map((c, i) => (i % 5 >= 3 || c.expect === "not" ? { ...c, q: `zebra ${i} gallops` } : c));
  assert.deepEqual(postingsOf(tree(t, { cases: swapped })), before);
  // Without an example question the postings are those of the items' own text.
  const nothing = postingsOf(tree(t, { cases: NINE.filter((c) => c.expect === "not") }));
  const items = Object.entries(ABOUT).map(([id, words]) => evalItem(id, words));
  assert.deepEqual(nothing, postingsOf(writeCatalog(tempDir(t), { items })));
  assert.notDeepEqual(nothing, before);
});

test("an example question is in no shipped file and in no answer", (t) => {
  const cases = structuredClone(NINE);
  cases[0].q = "zqfirst zqsecond zqthird crates";
  const dir = tree(t, { cases, over: { status: "accepted", since: "3.6.0" } });
  const { files } = buildCatalog(dir);
  for (const [name, bytes] of files) {
    const text = (isPacked(name) ? unpack(bytes) : bytes).toString("utf8");
    assert.ok(!text.includes("zqfirst zqsecond"), name);
    assert.equal(text.includes("zqfirst"), name === "postings.json.gz", name);
  }
  const { index } = loadEvalIndex(dir);
  const answer = search(index, { query: "zqfirst zqsecond zqthird" });
  assert.equal(answer.cards[0]?.id, "apple-scale");
  assert.ok(!JSON.stringify(answer).includes("zq"));
});

test("a new example question makes an item a changed one for the steal check", (t) => {
  const ranks = (cases) => {
    const { index, tree: loaded } = loadEvalIndex(tree(t, { cases }));
    return goldRanks(index, loaded.items, []).items;
  };
  const before = ranks(NINE);
  const differs = (cases) => {
    const now = ranks(cases);
    return Object.keys(now).filter((id) => now[id] !== before[id]);
  };
  assert.deepEqual(differs(NINE.map((c, i) => (i === 0 ? { ...c, q: "cider presses jam" } : c))), ["apple-scale"]);
  assert.deepEqual(differs(NINE.map((c, i) => (i === 3 ? { ...c, q: "cider presses jam" } : c))), []);
});

test("an example question is asked with itself left out of the index", (t) => {
  const cases = NINE.map((c, i) => (i === 0 ? { ...c, q: "zqfirst zqsecond zqthird" } : c));
  const { index, tree: loaded } = loadEvalIndex(tree(t, { cases }));
  const whole = JSON.stringify(index.postings);
  const { ranks } = goldRanks(index, loaded.items, []);
  assert.equal(ranks["apple-scale/f1"].rank, null, "it found itself");
  assert.equal(ranks["apple-scale/f2"].rank, 1, "the other examples and the item's own text still count");
  const [set] = runTriggers(index, loaded.items);
  assert.deepEqual([set.allFinds, set.finds], [{ passed: 5, total: 6 }, { passed: 2, total: 2 }]);
  assert.equal(JSON.stringify(index.postings), whole, "the index is as it was");
  assert.equal(search(index, { query: "zqfirst zqsecond zqthird" }).cards[0]?.id, "apple-scale", "a search does find it");

  // The counts are those of a build without the question, within a unit and the drift of the usual length.
  const own = loaded.items.find((i) => i.id === "apple-scale");
  const doc = index.postings.docs.indexOf(own.id);
  const countIn = ({ terms }, term) => (terms[term] ?? []).find((_, i, pairs) => i % 2 === 1 && pairs[i - 1] === doc) ?? 0;
  const wordsIn = ({ terms, lines }) => lines[doc].map((n) => Object.keys(terms)[n - 1] ?? "");
  const without = postingsOf(tree(t, { cases: NINE.map((c, i) => (i === 0 ? { ...c, expect: "not" } : c)) }));
  leavingOut(index, own, "zqfirst zqsecond zqthird", () => {
    for (const term of Object.keys(JSON.parse(whole).terms)) {
      const gap = Math.abs(countIn(index.postings, term) - countIn(without, term));
      assert.ok(gap <= 2, `${term}: ${gap}`);
    }
    assert.deepEqual(wordsIn(index.postings), wordsIn(without), "its line is out too");
  });
});

test("a find case counts the first two answers, a not case the first three", (t) => {
  const copy = (id) => evalItem(id, ABOUT["apple-scale"], { title: "apple scale", keywords: ["orchard scale", "crate weights", "drifting", "apple scale"] }, { body: `# apple-scale\n\nPlain text of ${ABOUT["apple-scale"]}.` });
  const cases = [...NINE.slice(0, 7), not(3, "drifting crate weights on some orchard scale", "plum-ledger"), NINE[8]];
  const above = (copies) => {
    const { index, tree: loaded } = loadEvalIndex(tree(t, { cases, extra: copies.map(copy) }));
    return runTriggers(index, loaded.items).find((r) => r.id === "apple-scale").failures;
  };
  const failed = (list) => list.map((f) => f.case);
  assert.deepEqual(failed(above(["aaa-copy"])), ["n3"], "second is found");
  const third = above(["aaa-copy", "aab-copy"]);
  assert.ok(third.every((f) => f.top[2] === "apple-scale"), JSON.stringify(third));
  assert.deepEqual(failed(third), [...cases.filter((c) => c.expect === "find").map((c) => c.id), "n3"].sort((a, b) => cases.findIndex((c) => c.id === a) - cases.findIndex((c) => c.id === b)), "third is not found, and still takes a neighbour's query");
});

test("an item that misses its shares at two passes with its finds counted in the first five, and the result says so", (t) => {
  const copy = (id) => evalItem(id, ABOUT["apple-scale"], { title: "apple scale", keywords: ["orchard scale", "crate weights", "drifting", "apple scale"] }, { body: `# apple-scale\n\nPlain text of ${ABOUT["apple-scale"]}.` });
  const at = (copies, cases = NINE) => {
    const { index, tree: loaded } = loadEvalIndex(tree(t, { cases, extra: copies.map(copy) }));
    return runTriggers(index, loaded.items).find((r) => r.id === "apple-scale");
  };
  const second = at(["aaa-copy"]);
  assert.deepEqual([second.ok, second.within, second.failed], [true, 2, []]);

  const fourth = at(["aaa-copy", "aab-copy", "aac-copy"]);
  assert.deepEqual([fourth.ok, fourth.within, fourth.failed], [true, 5, []]);
  // What it reports stays the count at two.
  assert.deepEqual([fourth.passed, fourth.finds, fourth.allFinds], [1, { passed: 0, total: 2 }, { passed: 0, total: 6 }]);
  assert.deepEqual(fourth.failures.map((f) => f.case), ["f1", "f2", "f3", "f4", "f5", "f6"]);

  const sixth = at(["aaa-copy", "aab-copy", "aac-copy", "aad-copy", "aae-copy"]);
  assert.deepEqual([sixth.ok, sixth.within, sixth.failed.length], [false, null, 2]);
  assert.match(sixth.failed.join("; "), /^1 of 3 test cases pass.*; 0 of 6 find cases pass/);

  // A case's own rank_max is not widened, and a not case still counts the first three.
  const strict = at(["aaa-copy", "aab-copy", "aac-copy"], NINE.map((c) => (c.expect === "find" ? { ...c, rank_max: 3 } : c)));
  assert.deepEqual([strict.ok, strict.within], [false, null]);
  const taking = [...NINE.slice(0, 7), not(3, "drifting crate weights on some orchard scale", "plum-ledger"), NINE[8]];
  assert.ok(at(["aaa-copy", "aab-copy"], taking).failures.some((f) => f.case === "n3"));
});

test("an item that copies a neighbour's words is stopped, naming the neighbour's queries", (t) => {
  const before = loadEvalIndex(tree(t));
  const baseline = goldRanks(before.index, before.tree.items, []);
  assert.deepEqual(steals(baseline, baseline), []);

  // The same words, and the neighbour's trigger words as its own.
  const copy = evalItem("aaa-copy", ABOUT["apple-scale"], { title: "apple scale", keywords: ["orchard scale", "crate weights", "drifting", "apple scale"] }, { body: `# apple-scale\n\nPlain text of ${ABOUT["apple-scale"]}.` });
  const after = loadEvalIndex(tree(t, { cases: NINE.map((c) => (c.expect === "find" ? { ...c, rank_max: 1 } : c)), extra: [copy] }));
  const stolen = steals(goldRanks(after.index, after.tree.items, []), baseline);
  assert.ok(stolen.length, "nothing was reported");
  assert.ok(stolen.every((s) => s.from === "apple-scale" && s.by.includes("aaa-copy")));
  assert.ok(stolen.some((s) => s.query === "apple-scale/f1"));
});

test("every item of this catalog has a trigger set of the size its tier and bundles ask for, and it passes both shares", () => {
  const { index, tree: loaded } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  const typed = new Set(loaded.bundles.flatMap((b) => b.bundle.members.filter((m) => !m.on_demand).map((m) => m.id)));
  const counts = loaded.items.map((i) => [i.id, i.trigger?.cases?.length ?? 0, i.meta.eval.cases, ...classOf(i.meta, SKILL_LIKE.includes(i.meta.kind) && typed.has(i.id)).slice(0, 2)]);
  assert.deepEqual(counts.filter(([, have, said, fewest, most]) => have !== said || have < fewest || have > most), []);
  assert.deepEqual(triggerFindings(loaded.items, { bundles: loaded.bundles, bank: [], planned: loaded.planned }), []);
  const failed = runTriggers(index, loaded.items).filter((r) => !r.ok).map((r) => `${r.id}: ${r.failed.join("; ")}`);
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
  const passed = (description) => {
    const { index, tree: loaded } = loadEvalIndex(tree(t, { cases: APART, about: "general notes", over: { description } }));
    const [r] = runTriggers(index, loaded.items);
    return [r.passed, r.total];
  };
  assert.deepEqual(passed(`Use when ${ABOUT["apple-scale"]}.`), [3, 3]);
  assert.deepEqual(passed("Use when general notes are wanted."), [1, 3]);
});

test("runTriggers says that an exception let an item through, and only when it did", (t) => {
  const run = (cases, about, over, exempt) => {
    const dir = tree(t, { cases, about, over });
    if (exempt) writeFiles(dir, { "eval-exempt.json": { schema: 1, items: [{ id: "apple-scale", reason: "an invented reason" }] } });
    const { index, tree: loaded } = loadEvalIndex(dir);
    const [r] = runTriggers(index, loaded.items);
    return [r.ok, r.exempt, r.failed.length > 0];
  };
  assert.deepEqual(run(APART, "general notes", {}, false), [false, false, true]);
  assert.deepEqual(run(APART, "general notes", {}, true), [true, true, true], "still measured, and it says what it misses");
  assert.deepEqual(run(NINE, ABOUT["apple-scale"], {}, true), [true, false, false]);
  assert.deepEqual(run(APART, "general notes", { tier: "experimental" }, true), [true, false, true], "the tier let it through");
});

test("the list of exceptions is closed, short and names items of the catalog, or nothing builds", (t) => {
  const said = (file, extra = []) => {
    const dir = tree(t, { extra });
    writeFiles(dir, { "eval-exempt.json": file });
    try {
      buildCatalog(dir);
      return "";
    } catch (e) {
      return e.findings.map((f) => `${f.rule} ${f.id}: ${f.message}`).join("\n");
    }
  };
  const list = (...ids) => ({ schema: 1, items: ids.map((id) => ({ id, reason: "an invented reason" })) });
  assert.equal(said(list("apple-scale", "pear-label")), "");
  assert.match(said(list("no-such-item")), /^CK-91 eval-exempt\.json: no-such-item is not an item: delete its entry$/m);
  assert.match(said({ schema: 1, items: [{ id: "apple-scale" }] }), /CK-91 eval-exempt\.json: .*reason is required/);
  assert.match(said({ schema: 1, items: [{ id: "apple-scale", reason: "   " }] }), /CK-91 eval-exempt\.json: .*reason/);
  assert.match(said(list("pear-label", "apple-scale")), /sorted, each there once/);
  assert.match(said(list("apple-scale", "apple-scale")), /sorted, each there once/);
  assert.match(said({ schema: 1, items: [{ id: "apple-scale", reason: "x", rules: [] }] }), /unknown key rules/);
  assert.match(said([]), /CK-91 eval-exempt\.json/);
  const more = ["box-a", "box-b", "box-c", "box-d", "box-e", "box-f", "box-g"];
  const extra = more.map((id) => evalItem(id, `${id} notes about cardboard`));
  assert.doesNotMatch(said(list(...more.slice(0, 6)), extra), /eval-exempt/);
  assert.match(said(list(...more), extra), /CK-91 eval-exempt\.json: .*7 entries \(at most 6\)/);
});

// The owner's decision names six; the five others miss their share only in the larger catalog and come with it.
test("the exceptions of this catalog are among the six the owner named, and each is needed", () => {
  const { index, tree: loaded } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  const named = loaded.evalExempt.items.map((e) => e.id);
  assert.deepEqual(named.filter((id) => !["bake-off", "bearings", "competitor-teardown", "final-review", "layman-debrief", "spike"].includes(id)), []);
  assert.deepEqual(needlessExemptions(loaded.items, runTriggers(index, loaded.items)), []);
});

test("the exceptions are in the lock and in no shipped file", (t) => {
  const plain = buildCatalog(tree(t));
  const dir = tree(t);
  writeFiles(dir, { "eval-exempt.json": { schema: 1, items: [{ id: "apple-scale", reason: "an invented reason" }] } });
  const listed = buildCatalog(dir);
  assert.notEqual(listed.lock.data_sha, plain.lock.data_sha);
  assert.equal(listed.lock.tree_sha, plain.lock.tree_sha);
  assert.deepEqual([...listed.files], [...plain.files]);
});
