// D6 (packs-2 P0.3): a pending proposal that nobody decides on expires after 14 days (a pack's included), swept lazily on the list and at
// session start; an expired one can be restored for 7 more days.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "../testkit/wrapup-fixtures.mjs";
import { addProposal, getProposal, listProposals, restore, sweep } from "../src/wrapup/store.mjs";
import { registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { queueRows, runWrapupReview } from "../src/wrapup/review.mjs";
import { DAY_MS, EXPIRY_DAYS, RESTORE_DAYS } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-wrapup-exp-" });
after(() => world.cleanup());
const P = world.project;
// (addProposal keeps created strictly increasing within a process, so each test starts a hundred days after the last)
let BASE = Date.parse("2026-12-01T09:00:00Z");
let T0 = BASE;
beforeEach(async () => {
  await world.reset();
  BASE += 100 * DAY_MS;
  T0 = BASE;
});

const add = (kind, extra, now = T0) => addProposal(P, { kind, title: `${kind} proposal`, session: "s1", ...extra }, { now });

test("the expiry is 14 days, restore 7, and a new proposal carries its expiry", () => {
  assert.deepEqual([EXPIRY_DAYS, RESTORE_DAYS], [14, 7]);
  const p = add("handoff", { body: "state" });
  assert.equal(p.expires - p.created, 14 * DAY_MS);
});

test("pending proposals of every kind (a note, a handoff, a pack's) are still pending on day 13 and expired on day 14", () => {
  const off = registerKindsForTest([{ name: "pkx-item", tier: "A", family: "pkx", needs: "text", label: "pkx item", counts: "other", evidence: false, schemaText: ' pkx-item: "text"' }], "pkx");
  try {
    const rows = [add("learning", { text: "a lasting fact about this repo" }), add("handoff", { body: "state" }), add("pkx-item", { text: "a pack's own proposal" })];
    assert.deepEqual(sweep(P, { now: T0 + 13 * DAY_MS + 3_600_000 }), { expired: 0, purged: 0, outdated: 0 });
    assert.ok(rows.every((r) => getProposal(P, r.id).status === "pending"));
    const day14 = sweep(P, { now: T0 + 14 * DAY_MS + 3_600_000 });
    assert.equal(day14.expired, 3);
    for (const r of rows) {
      const now = getProposal(P, r.id);
      assert.equal(now.status, "expired", r.kind);
      assert.equal(typeof now.expired_at, "number");
    }
  } finally {
    off();
  }
});

test("expiry is lazy: the queue's list sweeps, so an old proposal is gone from what review shows", async () => {
  add("handoff", { body: "old state" }, T0);
  add("test-gap", { text: "the parser has no test for empty input" }, T0 + 10 * DAY_MS);
  const later = T0 + 15 * DAY_MS;
  const { pending } = queueRows(P, { now: later });
  assert.deepEqual(pending.map((p) => p.kind), ["test-gap"], "the 15-day-old handoff expired; the 5-day-old gap waits");
  const out = [];
  assert.equal(await runWrapupReview({ cwd: P, out: (l) => out.push(l), ask: async () => "q", gate: async () => ({}), isTTY: false, opts: { list: true }, now: T0 + 25 * DAY_MS }), 0);
  assert.match(out.join("\n"), /nothing waits/i, "the gap is past 14 days too by day 25");
  assert.equal(listProposals(P, { status: "expired" }).length, 1, "the handoff expired on day 15 and was purged 7 days later");
  assert.equal(getProposal(P, listProposals(P)[0]?.id ?? "none")?.kind, "test-gap");
});

test("an expired proposal can be restored for 7 days, then it is purged; restore gives it another 14", () => {
  const p = add("handoff", { body: "state" });
  sweep(P, { now: T0 + 15 * DAY_MS });
  assert.equal(getProposal(P, p.id).status, "expired", "first sweep");
  const r = restore(P, p.id, { now: T0 + 18 * DAY_MS });
  assert.equal(r.ok, true);
  const back = getProposal(P, p.id);
  assert.equal(back.status, "pending");
  assert.equal(back.expires, T0 + 18 * DAY_MS + 14 * DAY_MS);
  sweep(P, { now: T0 + 18 * DAY_MS + 15 * DAY_MS });
  assert.equal(getProposal(P, p.id).status, "expired", "second sweep");
  assert.equal(restore(P, p.id, { now: T0 + 18 * DAY_MS + 15 * DAY_MS + 8 * DAY_MS }).ok, false, "more than 7 days after it expired");
  sweep(P, { now: T0 + 18 * DAY_MS + 15 * DAY_MS + 8 * DAY_MS });
  assert.equal(getProposal(P, p.id), null, "purged after the restore window");
});
