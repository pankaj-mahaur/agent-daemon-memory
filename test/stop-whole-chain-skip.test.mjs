// packs-2 P0.1a: the whole-chain Stop skip (dispatch.mjs, `pluginSkips("wrapup-stop")`) is kept. When ad's own entry runs the wrap-up's
// Stop step, the plugin's copy runs no Stop step at all (verify's included); an older dispatcher's entry is not credited with it
// (OWN_ONLY_STEPS, derived from the step tables), so the plugin runs the chain. The rows' bodies are spies here: what is asked is
// whether the chain is entered, whatever it would answer.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STEP_TABLE } from "../src/hooks/step-table.mjs";
import { CASES, buildTemplate, newRoot, runCase } from "../testkit/dispatch-golden.mjs";

const root = newRoot();
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const STOP = CASES.find((c) => c.name === "stop plain");

async function chainRuns(state) {
  const ran = [];
  const saved = STEP_TABLE.stop.map((row) => row.run);
  STEP_TABLE.stop.forEach((row) => (row.run = async () => (ran.push(row.name), null)));
  try {
    const r = await runCase(root, STOP, { launched: false, host: "claude", ...state });
    assert.equal(r.stdout, "{}");
  } finally {
    STEP_TABLE.stop.forEach((row, i) => (row.run = saved[i]));
  }
  return ran;
}

test("stop-whole-chain-skip: plugin, ad's own entry runs the Stop step: no Stop step runs, verify's included", async () => {
  await buildTemplate(root);
  assert.deepEqual(await chainRuns({ plugin: true, ad: "own" }), []);
});

test("stop-whole-chain-skip: plugin alone, or beside an older dispatcher or older `ad …` entries: the chain runs in order", async () => {
  await buildTemplate(root);
  for (const ad of ["none", "foreign", "legacy"]) assert.deepEqual(await chainRuns({ plugin: true, ad }), ["verify-stop", "wrapup-stop", "plan-stop", "handoff-draft"], `ad=${ad}`);
});

test("stop-whole-chain-skip: not the plugin's copy: the chain runs whatever else is installed", async () => {
  await buildTemplate(root);
  for (const ad of ["none", "own", "foreign", "legacy"]) assert.deepEqual(await chainRuns({ plugin: false, ad }), ["verify-stop", "wrapup-stop", "plan-stop", "handoff-draft"], `ad=${ad}`);
  assert.deepEqual(await chainRuns({ plugin: false, ad: "legacy", launched: true }), ["verify-stop", "wrapup-stop", "plan-stop", "handoff-draft"], "the launcher's copy: an older entry has no Stop step");
  assert.deepEqual(await chainRuns({ plugin: false, ad: "none", host: "codex" }), ["verify-stop", "wrapup-stop", "plan-stop", "handoff-draft"]);
});
