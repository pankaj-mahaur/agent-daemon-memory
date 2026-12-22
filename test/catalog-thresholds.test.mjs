// The gates of the search measurement only move up: each one is kept with the gates it had before.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { FLOORS, loosenedGates } from "../src/catalog/build/lint-later.mjs";
import { REPO_ROOT } from "../testkit/catalog-tree.mjs";

const thresholds = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "evals", "catalog", "thresholds.json"), "utf8"));

test("every gate is the newest of its history, and no step of the history loosened it", () => {
  for (const name of Object.keys(FLOORS)) {
    const { gate, history } = thresholds[name];
    assert.equal(history?.at(-1)?.gate, gate, `${name}: a changed gate gets a history row of its own`);
  }
  assert.deepEqual(loosenedGates(thresholds), []);
});

test("a gate looser than an earlier one is named, whichever way the metric runs", () => {
  const metric = (...gates) => ({ gate: gates.at(-1), history: gates.map((gate) => ({ gate })) });
  assert.deepEqual(loosenedGates({ hit_at_1: metric(0.7, 0.75), harmful_sibling_rate: metric(0.15, 0.1) }), []);
  assert.deepEqual(loosenedGates({ hit_at_1: metric(0.75, 0.7) }).map((l) => l.name), ["hit_at_1"]);
  assert.deepEqual(loosenedGates({ harmful_sibling_rate: metric(0.1, 0.15) }).map((l) => l.name), ["harmful_sibling_rate"]);
  // Loosened and tightened again in between is still a loosening.
  assert.deepEqual(loosenedGates({ hit_at_1: metric(0.75, 0.7, 0.8) }).map((l) => l.name), ["hit_at_1"]);
});
