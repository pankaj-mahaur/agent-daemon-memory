// packs-2 P0.1a (tool-before-latency-vs-base): scripts/hook-latency-compare.mjs, and the gate it implements: tool.before p50 within
// +10 ms of the base commit. The real comparison needs a second checkout: AD_LATENCY_BASE=<a checkout of the base commit> runs it
// (the PR's author does, and records the numbers). Without it this file checks the comparison itself on one tree against itself,
// where a harness that works finds only noise (the bound is loose: this runs beside a whole suite).

import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compare, p50, parseArgs } from "../scripts/hook-latency-compare.mjs";

const HEAD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("hook-latency-compare: arguments", () => {
  const o = parseArgs(["--base", "/b", "--runs", "5", "--budget-ms", "3", "--cases", "tool.before,stop"]);
  assert.deepEqual({ base: o.base, runs: o.runs, budgetMs: o.budgetMs, cases: o.cases, head: o.head }, { base: path.resolve("/b"), runs: 5, budgetMs: 3, cases: ["tool.before", "stop"], head: HEAD });
  assert.throws(() => parseArgs([]), /--base/);
  assert.throws(() => parseArgs(["--base", "/b", "--runs", "1"]), /runs/);
  assert.throws(() => parseArgs(["--base", "/b", "--nope"]), /unknown/);
  assert.equal(p50([5, 1, 9, 3, 7]), 5);
});

test("tool-before-latency-vs-base: the tree against itself shows no difference beyond noise", { timeout: 120_000 }, () => {
  const rows = compare({ base: HEAD, head: HEAD, cases: ["tool.before", "tool.before:plugin"], runs: 7, budgetMs: 1000 });
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.ok(r.base > 0 && r.head > 0, r.spec);
    assert.ok(Math.abs(r.delta) < 1000, `${r.spec}: ${r.delta.toFixed(1)} ms between a tree and itself`);
    assert.ok(r.ok);
  }
});

test("tool-before-latency-vs-base: against a base checkout (AD_LATENCY_BASE): within +10 ms", { timeout: 170_000, skip: !process.env.AD_LATENCY_BASE && "set AD_LATENCY_BASE to a checkout of the base commit" }, () => {
  const rows = compare({ base: path.resolve(process.env.AD_LATENCY_BASE), head: HEAD, cases: ["tool.before", "tool.before:plugin"], runs: 21, budgetMs: 10 });
  for (const r of rows) assert.ok(r.ok, `${r.spec}: base ${r.base.toFixed(1)} ms, head ${r.head.toFixed(1)} ms, delta ${r.delta.toFixed(1)} ms`);
});
