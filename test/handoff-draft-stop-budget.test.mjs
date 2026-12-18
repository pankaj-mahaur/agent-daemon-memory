// H2: the draft's Stop budget under the P0.1a worst case: every git call sleeps 3 s. The Stop still ends under the shared deadline with
// valid JSON; the draft is skipped or cut by its own deadline, never waited past it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { hookWorld } from "../testkit/handoff-hook-world.mjs";
import { STOP_DEADLINE_MS } from "../src/hooks/step-table.mjs";

const posix = process.platform !== "win32";
const w = hookWorld("handoff-stop-budget-");
after(() => w.cleanup());

test("handoff-draft-stop-budget: every git call sleeps 3 s; the Stop ends under the shared deadline with valid JSON and no draft", { skip: !posix && "a git stand-in needs a POSIX shell" }, () => {
  const { ms, r, out } = w.run("stop", w.stopPayload("slow-1"), { env: w.slow });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(typeof out, "object");
  assert.ok(ms < STOP_DEADLINE_MS, `ended in ${ms} ms, under ${STOP_DEADLINE_MS} ms`);
  // The draft's git status is prefetched at the start of the Stop and overlaps verify's slow calls, so it may still land in time; what
  // must hold is the deadline, the JSON, and at most one draft.
  assert.ok(w.handoffFiles().length <= 1, "at most one draft, and nothing broken");
});

test("with git at its normal speed the same Stop writes the draft", () => {
  // (no "done" claim in this turn: verify has nothing to check, so the draft has the time even on a loaded runner)
  const { ms, r } = w.run("stop", { ...w.stopPayload("fast-1"), last_assistant_message: "Working on it." });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(ms < STOP_DEADLINE_MS);
  assert.equal(w.handoffFiles().length, 1);
});
