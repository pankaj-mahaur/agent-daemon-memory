// H2: the draft is an `after` row: it runs even when an earlier Stop row blocked the turn, and it cannot block itself.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { hookWorld } from "../testkit/handoff-hook-world.mjs";
import { PACK_ROWS } from "../src/packs/step-rows.mjs";
import { STEP_TABLE } from "../src/hooks/step-table.mjs";

const w = hookWorld("handoff-after-block-");
after(() => w.cleanup());

test("the handoff-draft row is the last Stop row, `after`, with 600 ms needed", () => {
  const rows = STEP_TABLE.stop;
  assert.equal(rows.at(-1).name, "handoff-draft");
  assert.equal(rows.at(-1).after, true);
  assert.equal(rows.at(-1).minLeftMs, 600);
  assert.equal(rows.at(-1).id, "handoff.handoff-draft");
  assert.deepEqual(PACK_ROWS.stop.map((r) => r.name), ["plan-stop", "handoff-draft"]);
});

test("an earlier row blocks (verify: a done claim over unverified code) and the draft is still written", () => {
  const { out } = w.run("stop", w.stopPayload("blocked-1"));
  assert.equal(out.decision, "block", "the control: verify's step blocks this turn");
  const files = w.handoffFiles();
  assert.equal(files.length, 1, "the draft was written behind the block");
  const rec = JSON.parse(fs.readFileSync(files[0], "utf8"));
  assert.equal(rec.source, "stop");
  assert.equal(rec.notes, null);
  assert.deepEqual(rec.facts.dirtyFiles, ["a.js"]);
  assert.equal(out.systemMessage === undefined || !/handoff/i.test(out.systemMessage), true, "the draft's message is dropped: it adds nothing to the block");
});
