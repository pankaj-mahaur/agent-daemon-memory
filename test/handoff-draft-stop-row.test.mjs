// H2: the draft is a quiet Stop row: it is written, and the turn ends with nothing said, whatever the reply claimed.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { hookWorld } from "../testkit/handoff-hook-world.mjs";
import { STEP_TABLE } from "../src/hooks/step-table.mjs";

const w = hookWorld("handoff-after-block-");
after(() => w.cleanup());

test("the handoff-draft row is the last Stop row, this package's own, with 600 ms needed", () => {
  const rows = STEP_TABLE.stop;
  assert.equal(rows.at(-1).name, "handoff-draft");
  assert.equal(rows.at(-1).own, true);
  assert.equal(rows.at(-1).minLeftMs, 600);
  assert.equal(rows.at(-1).id, "handoff.handoff-draft");
});

test("a done claim over unverified code: no block, no line, and the draft is written", () => {
  const { out } = w.run("stop", w.stopPayload("claim-1"));
  assert.deepEqual(out, {});
  const files = w.handoffFiles();
  assert.equal(files.length, 1);
  const rec = JSON.parse(fs.readFileSync(files[0], "utf8"));
  assert.equal(rec.source, "stop");
  assert.equal(rec.notes, null);
  assert.deepEqual(rec.facts.dirtyFiles, ["a.js"]);
});
