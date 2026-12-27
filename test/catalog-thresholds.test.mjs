// The gates of the search measurement only move up: each one is kept with the gates it had before.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gateFailures, gateLines, gatesFor, isPrerelease } from "../src/catalog/build/eval/bench.mjs";
import { BETA_FLOORS, betaFindings, FLOORS, loosenedGates } from "../src/catalog/build/lint-later.mjs";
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

const STABLE = { hit_at_1: { gate: 0.7 }, recall_at_5: { gate: 0.9 }, harmful_sibling_rate: { gate: 0.15 }, no_answer_precision: { gate: 0.85 } };
/** The stable gates with a beta gate for hit@1: its history, and what else to change in it. */
const withBeta = (gates = [0.66], over = {}) => ({
  ...STABLE,
  hit_at_1: { gate: 0.7, beta: { gate: gates.at(-1), date: "2026-12-27", reason: "an invented reason", history: gates.map((gate) => ({ gate })), ...over } },
});
const MEASURED = { hit_at_1: 0.679, recall_at_5: 0.95, harmful_sibling_rate: 0.1, no_answer_precision: 0.9 };

test("the committed beta gates are for the two metrics the owner named, each with a reason, a date and its history", () => {
  assert.deepEqual(Object.keys(FLOORS).filter((name) => thresholds[name].beta).sort(), Object.keys(BETA_FLOORS).sort());
  assert.deepEqual(betaFindings(thresholds), []);
});

test("a prerelease is held to the beta gate, a stable version never is", () => {
  assert.deepEqual(["3.6.0-beta.1", "3.6.0-rc.1", "3.6.0", "3.6.0+build-7", undefined].map(isPrerelease), [true, true, false, false, false]);
  const gates = withBeta();
  assert.deepEqual(gateFailures(MEASURED, gates, "3.6.0-beta.1"), []);
  for (const version of ["3.6.0", undefined]) assert.deepEqual(gateFailures(MEASURED, gates, version), ["hit_at_1 0.679 is under its gate 0.7"]);
  assert.deepEqual(gateFailures({ ...MEASURED, hit_at_1: 0.65 }, gates, "3.6.0-beta.1"), ["hit_at_1 0.65 is under its beta gate 0.66"]);
  // The metrics without a beta gate are held to the stable one in a beta too.
  assert.match(gateFailures({ ...MEASURED, recall_at_5: 0.89 }, gates, "3.6.0-beta.1").join(), /recall_at_5 0.89 is under its gate 0.9/);
  assert.match(gateFailures({ ...MEASURED, harmful_sibling_rate: 0.16 }, gates, "3.6.0-beta.1").join(), /harmful_sibling_rate/);
});

test("a beta gate has its own rules, and one that breaks them is not used", () => {
  const said = (gates) => betaFindings(gates).map((f) => `${f.name}: ${f.message}`).join("\n");
  assert.equal(said(withBeta([0.66, 0.68])), "");
  const broken = [
    [withBeta([0.71]), /hit_at_1: beta gate 0.71 is above the stable gate 0.7/],
    [withBeta([0.68, 0.67]), /hit_at_1: beta gate 0.67 is looser than the 0.68 it was/],
    [withBeta([0.68, 0.67, 0.69]), /beta gate 0.67 is looser than the 0.68 it was/],
    [withBeta([0.66], { gate: 0.67 }), /history row/],
    [withBeta([0.66], { history: undefined }), /history row/],
    [withBeta([0.65]), /beta gate 0.65 is looser than 0.66/],
    [withBeta([0.66], { reason: " " }), /needs a reason/],
    [withBeta([0.66], { date: "soon" }), /needs a date/],
    [withBeta(["0.66"]), /needs a number/],
    [{ ...STABLE, hit_at_1: { gate: 0.7, beta: 0.66 } }, /needs a number/],
    [{ ...STABLE, harmful_sibling_rate: { gate: 0.15, beta: { ...withBeta().hit_at_1.beta, gate: 0.2 } } }, /harmful_sibling_rate: has no beta gate/],
    [{ ...STABLE, no_answer_precision: { gate: 0.85, beta: { ...withBeta().hit_at_1.beta, gate: 0.8 } } }, /no_answer_precision: has no beta gate/],
  ];
  for (const [gates, pattern] of broken) {
    assert.match(said(gates), pattern);
    assert.ok(Object.values(gatesFor(gates, "3.6.0-beta.1")).every((g) => !g.beta && g.gate === g.stable), `${pattern}: the stable gates hold`);
  }
});

test("a run says which gates it was held to and what is missing to a stable release", () => {
  const lines = (version, metrics = MEASURED) => gateLines({ frozen: metrics }, withBeta(), version).join("\n");
  assert.equal(lines("3.6.0"), "gates: the stable ones, for 3.6.0");
  assert.match(lines("3.6.0-beta.1"), /^gates: 3\.6\.0-beta\.1 is a prerelease, held to the beta gate of hit_at_1 0\.66 \(stable 0\.7\); every other metric to its stable gate$/m);
  assert.match(lines("3.6.0-beta.1"), /^missing to a stable release: frozen hit_at_1 0\.679 of 0\.7$/m);
  assert.match(lines("3.6.0-beta.1", { ...MEASURED, hit_at_1: 0.7 }), /^missing to a stable release: nothing in these numbers$/m);
  assert.equal(gateLines({ frozen: MEASURED }, STABLE, "3.6.0-beta.1").join(), "gates: the stable ones, for 3.6.0-beta.1");
});
