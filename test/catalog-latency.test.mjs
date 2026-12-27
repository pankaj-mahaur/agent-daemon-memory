// The two budgets a person or a tool call feels, at a catalog of 800 invented items: loading the
// data, and one whole search answer with its text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { loadIndex } from "../src/catalog/runtime/index.mjs";
import { getAnswer, searchAnswer } from "../src/catalog/runtime/answers.mjs";
import { syntheticItems } from "../testkit/catalog-tree.mjs";
import { builtData } from "../testkit/catalog-serve.mjs";

const median = (times) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
const timed = (fn) => {
  const start = performance.now();
  const value = fn();
  return [performance.now() - start, value];
};

test("800 items: a cold load within 150 ms, a search answer within 400 ms, a load and one item within 250 ms", (t) => {
  const items = syntheticItems(800);
  const data = builtData(t, items, { version: "9.9.9" });
  const loads = Array.from({ length: 5 }, () => timed(() => loadIndex(data, { version: "9.9.9" }))[0]);
  const index = loadIndex(data, { version: "9.9.9" });
  const queries = index.rows.slice(0, 25).map((r) => r.summary);
  const finds = queries.map((query) => timed(() => searchAnswer(index, { query }))[0]);
  const gets = index.rows.slice(0, 25).map((r) => timed(() => getAnswer(loadIndex(data, { version: "9.9.9" }), { id: r.id }))[0]);
  t.diagnostic(`load median ${median(loads).toFixed(1)} ms, find median ${median(finds).toFixed(1)} ms (max ${Math.max(...finds).toFixed(1)}), load and get median ${median(gets).toFixed(1)} ms`);
  assert.ok(median(loads) <= 150, `load ${median(loads)}`);
  assert.ok(median(finds) <= 400, `find ${median(finds)}`);
  assert.ok(median(gets) <= 250, `load and get ${median(gets)}`);
});
