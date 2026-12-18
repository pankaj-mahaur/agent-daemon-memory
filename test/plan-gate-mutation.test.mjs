// PL3: every mutant of the gate's decision rules is caught (scripts/plan-gate-mutation.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runMutations, MUTATIONS } from "../scripts/plan-gate-mutation.mjs";

test("every gate mutant is killed, and every mutation still applies", async () => {
  const r = await runMutations();
  assert.deepEqual(r.baseFailing, []);
  assert.equal(r.results.length, MUTATIONS.length);
  for (const x of r.results) assert.equal(x.status, "killed", `${x.name}: ${x.status}`);
});
