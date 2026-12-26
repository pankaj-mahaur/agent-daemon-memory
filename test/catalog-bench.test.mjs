// The routing bench: the metric numbers by hand, the bank's hygiene, the gates, and the committed
// bank and thresholds of this repo. Fixture items and words are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bankFindings, gateFailures, normalQuery, parseBank, score, splitOf, textProblem } from "../src/catalog/build/eval/bench.mjs";
import { loadEvalIndex } from "../src/catalog/build/eval/load.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { search } from "../src/catalog/runtime/search.mjs";
import { evaluate } from "../scripts/catalog-eval.mjs";
import { REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";
import { ABOUT, evalBank, evalItem, THRESHOLDS, writeEvalRoot } from "../testkit/catalog-eval.mjs";

const MINE = { sha: "a1", category: "debug", kind: "skill" };
const ITEMS = new Map(["a", "b", "c", "d"].map((id) => [id, MINE]));

/** One measured row: what search answered (`ids`), and its full ranking when that differs. */
const answer = (gold, ids, over = {}) => {
  const { full = ids, status = ids.length ? "ok" : "no-match", ...row } = over;
  return { row: { gold, acceptable: [], harmful: [], intent: gold.length > 1 ? "multi" : gold.length ? "single" : "none", stack: null, ...row }, ids, full, status };
};

test("the metrics of a twelve-row bank match the numbers worked out by hand", () => {
  const rows = [
    answer(["a"], ["a", "b"]), //                                    hit
    answer(["a"], ["b", "a"], { harmful: ["b"] }), //                rank 2, the harmful one above it
    answer(["a"], ["a", "b"], { harmful: ["b"] }), //                hit, harmful still in the first 3
    answer(["a"], ["b", "c", "d", "a"]), //                          rank 4
    answer(["a"], []), //                                            missed: no confident match
    answer(["a"], ["b", "c"], { full: ["b", "c", "d", "b", "c", "a"] }), // only the full ranking has it
    answer(["a"], ["c", "a"], { acceptable: ["c"] }), //             hit through `acceptable`
    answer(["b"], ["b"]), //                                         hit
    answer(["a", "b"], ["a", "c", "b"]), //                          multi, both in the first 5
    answer(["a", "b"], ["a", "c"]), //                               multi, one missing
    answer([], []), //                                               rightly empty
    answer([], ["a"]), //                                            should have been empty
  ];
  const m = score(rows, ITEMS);
  assert.equal(m.rows, 12);
  assert.equal(m.single, 8);
  assert.equal(m.hit_at_1, 0.5); // rows 1, 3, 7, 8
  assert.equal(m.wrong_first, 0.375); // rows 2, 4, 6
  assert.equal(m.miss_empty, 0.125); // row 5
  assert.equal(m.hit_at_1 + m.wrong_first + m.miss_empty, 1);
  assert.equal(m.recall_at_3, 0.625); // rows 1, 2, 3, 7, 8
  assert.equal(m.recall_at_5, 0.75); // and row 4
  assert.equal(m.recall_at_10, 0.875); // and row 6
  assert.equal(m.harmful_sibling_rate, 0.5); // of rows 2 and 3, row 2
  assert.equal(m.clean_hit_at_1, 0.375); // rows 1, 7, 8
  assert.equal(m.no_answer_precision, 0.5);
  assert.equal(m.multi_intent_at_5, 0.5);
});

test("a row is frozen or dev by the hash of its id, never by hand", () => {
  const splits = Array.from({ length: 1000 }, (_, i) => splitOf(`q${String(i).padStart(4, "0")}`));
  assert.ok(splits.every((s) => s === "dev" || s === "frozen"));
  const frozen = splits.filter((s) => s === "frozen").length / splits.length;
  assert.ok(frozen > 0.36 && frozen < 0.44, `frozen share ${frozen}`);
});

test("bank hygiene names each kind of bad row", (t) => {
  const root = writeEvalRoot(tempDir(t));
  const items = loadCatalog(path.join(root, "catalog")).items;
  const good = evalBank();
  const say = (change) => {
    const rows = structuredClone(good);
    change(rows);
    return bankFindings(rows, items, { composition: false }).join("\n");
  };
  assert.equal(say(() => {}), "");
  assert.match(say((r) => (r[0].gold = ["no-such-item"])), /unknown id no-such-item/);
  assert.match(say((r) => (r[1].q = r[0].q.toUpperCase())), /same query as/);
  assert.match(say((r) => (r[0].q = "invented steps for the apple shed")), /leaks the description/);
  assert.match(say((r) => (r[0].q = "open apple-scale for the drifting weights")), /holds the id apple-scale/);
  assert.match(say((r) => (r[0].split = r[0].split === "dev" ? "frozen" : "dev")), /split/);
  assert.match(say((r) => (r[0].q = "weights drift")), /words/);
  assert.match(say((r) => (r[0].intent = "multi")), /gold/);
  for (const id of ["q123", "q123456", "q1234x", "1234"]) assert.match(say((r) => Object.assign(r[0], { id, split: splitOf(id) })), /four or five digits/, id);
  for (const id of ["q9001", "q70001"]) assert.equal(say((r) => Object.assign(r[0], { id, split: splitOf(id) })), "", id);
  assert.match(say((r) => Object.assign(r[0], { id: r[1].id, split: r[1].split })), /used once/);
  assert.match(bankFindings(good, items).join("\n"), /at least 400 rows/);
});

test("a bank row that repeats an example question is refused, one that repeats an unseen case is the trigger check's", () => {
  const asked = "the big orchard scale shows a new weight for the same crate every single morning";
  const items = Object.entries(ABOUT).map(([id, about]) => ({ ...evalItem(id, about), id }));
  const said = (q, at) => {
    const cases = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, q: i === at ? asked : `case number ${i} of the set`, expect: "find", style: "direct" }));
    const holding = items.map((i) => (i.id === "fig-ladder" ? { ...i, trigger: { schema: 1, item: i.id, cases } } : i));
    const rows = evalBank();
    rows[0].q = q;
    return bankFindings(rows, holding, { composition: false }).join("\n");
  };
  const refused = /^q0001: repeats an example question of fig-ladder/;
  assert.match(said(asked, 0), refused);
  assert.match(said(`${asked.toUpperCase()}!`, 2), refused);
  assert.match(said(`${asked} too`, 1), refused, "all but the same");
  assert.equal(said(asked, 3), "");
  assert.equal(said("orchard scale shows drifting crate weights", 0), "");
});

test("the bench passes on the fixture index and fails when an item's words are weakened", (t) => {
  const passing = evaluate(writeEvalRoot(tempDir(t)), { composition: false });
  assert.deepEqual(passing.problems, []);
  assert.equal(passing.asAccepted, 4, "proposed items are measured read as accepted");

  const items = Object.entries(ABOUT).map(([id, about]) => evalItem(id, ["apple-scale", "pear-label"].includes(id) ? "general notes" : about, {}, { body: "# Notes\n\nPlain." }));
  const weak = evaluate(writeEvalRoot(tempDir(t), { items }), { composition: false });
  assert.match(weak.problems.join("\n"), /hit_at_1 .* under its gate/);
});

// Whoever reworks a failing item reads this output, and must not tune its words to the test split.
/** Four finds and five not cases in nine places: the third and fourth find are the finds of the test split. */
function nine(item, finds, rival) {
  const [a, b, c, d] = finds.map((q, i) => ({ id: `f${i + 1}`, q, expect: "find", style: "direct" }));
  const n = ["kites", "canoes", "gliders", "sleds", "drums"].map((word, i) => ({ id: `n${i + 1}`, q: `an unrelated chore about ${word} near ${item.split("-")[0]}s`, expect: "not", competitor: rival, style: "near-miss" }));
  return [a, b, n[0], c, n[1], n[2], n[3], n[4], d];
}

test("a failing test case is named by its id and what stood there, never by its text", (t) => {
  const items = Object.entries(ABOUT).map(([id, about]) => evalItem(id, id === "apple-scale" ? "general notes" : about));
  const set = (item, finds, rival) => ({
    schema: 1,
    item,
    cases: nine(item, finds, rival),
  });
  const hidden = "the orchard scale reads drifting crate weights again";
  items[0].trigger = set("apple-scale", ["kites tangle above playgrounds", "canoes leak near jetties", "pianos want tuning before friday", hidden], "pear-label");
  items[1].trigger = set("pear-label", ["barrel stickers peel again", "the cellar labels will not stay", "cold barrels shed their stickers", "stickers curl in the cellar"], "apple-scale");
  const bank = evalBank().filter((r) => !r.gold.includes("apple-scale"));
  const printed = evaluate(writeEvalRoot(tempDir(t), { items, bank }), { composition: false }).problems.join("\n");
  assert.match(printed, /^trigger set of apple-scale: /m);
  assert.ok(!printed.includes(hidden), "the text of a test case was printed");
  assert.match(printed, /^ {2}f4 -> /m);
  assert.match(printed, /^trigger set of apple-scale: .*under 75 percent of the test split; .*find cases pass over both splits, under 60 percent/m);
  assert.match(printed, /^ {2}f1 -> /m, "a train find that finds nothing is named when the share of all finds fails");
});

// The other fields repeat a description's words, so no rank moves when it alone gets worse.
test("a description weakened on its own fails against the baseline's words", (t) => {
  const set = (item, finds, rival) => ({
    schema: 1,
    item,
    cases: nine(item, finds, rival),
  });
  // Two items with a set, since a fixture's sets may only name each other; apple-scale's own bank rows would leak.
  const bank = evalBank().filter((r) => !r.gold.includes("apple-scale"));
  const root = (description) => {
    const items = Object.entries(ABOUT).map(([id, about]) => evalItem(id, about, id === "apple-scale" ? { description } : {}));
    items[0].trigger = set("apple-scale", ["orchard scale shows drifting crate weights", "crate weights drift on that scale", "the orchard scale reads crate weights wrong", "drifting numbers on the scale"], "pear-label");
    items[1].trigger = set("pear-label", ["barrel stickers peel again", "the cellar labels will not stay", "cold barrels shed their stickers", "stickers curl in the cellar"], "apple-scale");
    return writeEvalRoot(tempDir(t), { items, bank });
  };
  const before = root(`Use when ${ABOUT["apple-scale"]}.`);
  const passed = evaluate(before, { full: true, baseline: true, composition: false });
  assert.deepEqual(passed.problems, []);
  assert.match(passed.lines.join("\n"), /6 of 6 test cases \(find 4 of 4, not 2 of 2\)/);
  assert.match(passed.lines.join("\n"), /find cases over both splits: 8 of 8/);

  const against = (description) => {
    const next = root(description);
    fs.copyFileSync(path.join(before, "evals", "catalog", "baseline-ranks.json"), path.join(next, "evals", "catalog", "baseline-ranks.json"));
    return evaluate(next, { composition: false }).problems;
  };
  assert.deepEqual(against("Use when general notes are wanted."), ["description of apple-scale shares a word with 0 of its 4 find queries (4 at the baseline)"]);
  assert.deepEqual(against("Use when a scale or its crate weights drift in an orchard."), [], "a rewrite that keeps the words");
});

test("a gate is at least, or at most, its number, and a missing one fails", () => {
  const met = { hit_at_1: 0.7, recall_at_5: 0.9, harmful_sibling_rate: 0.15, no_answer_precision: 0.85 };
  assert.deepEqual(gateFailures(met, THRESHOLDS), []);
  assert.match(gateFailures({ ...met, harmful_sibling_rate: 0.16 }, THRESHOLDS).join("\n"), /harmful_sibling_rate 0.16 is over its gate 0.15/);
  const { recall_at_5, ...rest } = THRESHOLDS;
  assert.match(gateFailures(met, rest).join("\n"), /recall_at_5 has no gate/);
});

test("--record writes the hashes it measured and says the items were read as accepted", (t) => {
  const root = writeEvalRoot(tempDir(t));
  const result = evaluate(root, { full: true, record: true, baseline: true, composition: false, today: "2030-01-02" });
  assert.deepEqual(result.problems, []);
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  const record = read("catalog/generated/eval-record.json");
  assert.equal(record.date, "2030-01-02");
  assert.equal(record.read_as_accepted, 4);
  for (const key of ["lock_hash", "bank_sha", "thresholds_sha", "search_sha"]) assert.match(record[key], /^[0-9a-f]{64}$/, key);
  assert.equal(record.metrics.frozen.hit_at_1, 1);
  assert.equal(read("evals/catalog/baseline.json").read_as_accepted, 4);
  assert.ok(Object.keys(read("evals/catalog/baseline-ranks.json").ranks).length > 0);
});

test("a record is written only by a full run that passed; a baseline says that it did not", (t) => {
  const thresholds = { ...THRESHOLDS, hit_at_1: { floor: 0.7, target: 0.8, gate: 1.01 } };
  const root = writeEvalRoot(tempDir(t), { thresholds });
  assert.ok(evaluate(root, { full: true, record: true, baseline: true, composition: false }).problems.length);
  assert.ok(!fs.existsSync(path.join(root, "catalog", "generated", "eval-record.json")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "evals", "catalog", "baseline.json"), "utf8")).passed, false);
  assert.throws(() => evaluate(root, { record: true }), /--full/);
});

test("the committed bank is clean and big enough, its gates are at the floors, and they are met", () => {
  const read = (name) => fs.readFileSync(path.join(REPO_ROOT, "evals", "catalog", name), "utf8");
  const thresholds = JSON.parse(read("thresholds.json"));
  for (const name of ["hit_at_1", "recall_at_5", "no_answer_precision"]) assert.ok(thresholds[name].gate >= THRESHOLDS[name].floor, name);
  assert.ok(thresholds.harmful_sibling_rate.gate <= THRESHOLDS.harmful_sibling_rate.floor);
  const rows = parseBank(read("queries.jsonl"));
  assert.ok(rows.length >= 400, `${rows.length} rows`);
  assert.ok(rows.filter((r) => r.intent === "none").length >= rows.length * 0.08, "queries with no answer");
  assert.deepEqual(bankFindings(rows, loadCatalog(path.join(REPO_ROOT, "catalog")).items), []);
  // The trigger sets have their own test; this one holds the bench gates on every split.
  const { metrics } = evaluate(REPO_ROOT, { full: true });
  for (const split of ["dev", "frozen", "all"]) assert.deepEqual(gateFailures(metrics[split], thresholds), [], split);
});

test("the two requests that used to find nothing now find an item", () => {
  const { index } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  assert.equal(search(index, { query: "change many files with a script or sed" }).cards[0]?.id, "safe-scripted-edits");
  assert.ok(search(index, { query: "db migration" }).cards.some((c) => ["ship-it", "server-ops-safety", "schema-change"].includes(c.id)));
});

test("a run that fails leaves the ranks of the last good one, so a stolen query stays stolen", (t) => {
  const root = writeEvalRoot(tempDir(t));
  const ranksFile = path.join(root, "evals", "catalog", "baseline-ranks.json");
  const options = { full: true, baseline: true, record: true, composition: false };
  assert.deepEqual(evaluate(root, options).problems, []);
  const good = fs.readFileSync(ranksFile, "utf8");

  // A newcomer with a neighbour's words as its own; only the steal check can fail at these gates.
  const open = Object.fromEntries(["hit_at_1", "recall_at_5", "no_answer_precision"].map((m) => [m, { gate: 0 }]));
  const items = Object.entries(ABOUT).map(([id, about]) => evalItem(id, about));
  items.push(evalItem("aaa-copy", ABOUT["apple-scale"], { title: "apple scale", keywords: ["orchard scale", "crate weights", "drifting", "apple scale"] }));
  writeEvalRoot(root, { items, thresholds: { schema: 1, ...open, harmful_sibling_rate: { gate: 1 } } });
  fs.rmSync(path.join(root, "catalog", "generated"), { recursive: true, force: true });

  for (const run of [1, 2]) {
    assert.match(evaluate(root, options).problems.join("\n"), /aaa-copy takes q\d{4} from apple-scale/, `run ${run}`);
    assert.equal(fs.readFileSync(ranksFile, "utf8"), good, `run ${run}`);
    assert.equal(fs.existsSync(path.join(root, "catalog", "generated", "eval-record.json")), false, `run ${run}`);
  }
});

test("requests no item serves are rated on their own, and only a full run reports it", (t) => {
  const root = writeEvalRoot(tempDir(t));
  const rows = [{ q: "tune a church organ this sunday" }, { q: "orchard scale shows drifting crate weights" }];
  fs.writeFileSync(path.join(root, "evals", "catalog", "unserved.jsonl"), rows.map((r) => `${JSON.stringify(r)}\n`).join(""));
  const full = evaluate(root, { full: true, composition: false });
  assert.match(full.lines.join("\n"), /^unserved requests: 1 of 2 answered "no confident match" \(0\.5, reported, not gated\)$/m);
  assert.deepEqual(full.problems, []);
  assert.doesNotMatch(evaluate(root, { composition: false }).lines.join("\n"), /unserved/);
});

test("the unserved requests of this repo are plain English and none repeats the bank", () => {
  const read = (name) => fs.readFileSync(path.join(REPO_ROOT, "evals", "catalog", name), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const rows = read("unserved.jsonl");
  const banked = new Set(read("queries.jsonl").map((r) => normalQuery(r.q)));
  assert.ok(rows.length >= 20);
  for (const { q } of rows) {
    assert.equal(textProblem(q, "direct"), null, q);
    assert.ok(!banked.has(normalQuery(q)), q);
  }
});
