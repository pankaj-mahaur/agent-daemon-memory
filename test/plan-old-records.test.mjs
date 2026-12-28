// Plans written by a version that had approvals: they still open, read as "in progress n/m", and lose the approval fields on the next write.
// Also what an amend keeps (ticks of unchanged steps) and refuses, and the typed verbs of that version.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { writeRecord } from "../src/packs/store.mjs";
import { STORE, amendPlan, readPlan } from "../src/packs/plan/store.mjs";
import { planLine, planSummary, planView } from "../src/packs/plan/render.mjs";
import { parsePlanCommand } from "../src/packs/plan/command.mjs";
import { packTypedHandlers } from "../src/hooks/core/pack-typed.mjs";
import { PACK_ROWS } from "../src/packs/step-rows.mjs";
import { allRows } from "../src/hooks/step-table.mjs";
import { planFixture } from "../testkit/plan-fixture.mjs";

const F = planFixture("plan-old-");
after(F.cleanup);

test("a stored plan with a hash, an approval and a waiver opens as an ordinary plan in progress", () => {
  for (const approval of [null, { plan: "p", project: "x", hash: "f".repeat(64), session: "s", by: "user", at: 1, mac: "0".repeat(64) }, "garbage"]) {
    const c = F.fresh();
    const p = F.plan(c, { checklist: ["one", "two"] });
    writeRecord(c.root, STORE, c.project, p.id, { ...p, hash: "f".repeat(64), approval, waiver: { by: "user", at: 1 } });
    const old = readPlan(c.root, c.project, p.id);
    assert.ok(old, "the record still verifies");
    for (const text of [planView(old), planLine(old).full, planSummary(old).join("\n")]) {
      assert.match(text, /in progress 0\/2/);
      assert.doesNotMatch(text, /approv|void/i);
    }
    const { record } = amendPlan({ root: c.root, project: c.project, session: c.session, input: { done: [1] } });
    const next = readPlan(c.root, c.project, record.id);
    for (const k of ["hash", "approval", "waiver"]) assert.equal(k in next, false, k);
    assert.match(planLine(next).full, /in progress 1\/2/);
  }
});

test("a reworded step keeps the ticks of the steps that did not change", () => {
  const c = F.fresh();
  F.plan(c, { checklist: ["one", "two", "three"] });
  amendPlan({ root: c.root, project: c.project, session: c.session, input: { done: [1, 3] } });
  const { record } = amendPlan({ root: c.root, project: c.project, session: c.session, input: { checklist: ["one", "two, reworded", "three"] } });
  assert.deepEqual(record.checklist.map((x) => x.done), [true, false, true]);
});

test("amend refuses a tick past the checklist, a note over 200 characters, an empty note, and a plan that does not exist", () => {
  const c = F.fresh();
  const amend = (input) => () => amendPlan({ root: c.root, project: c.project, session: c.session, input });
  assert.throws(amend({ note: "n" }), /no plan to amend/);
  F.plan(c);
  assert.throws(amend({ done: [2] }), /the checklist has 1 item/);
  assert.throws(amend({ note: "x".repeat(201) }), /note is over 200/);
  assert.throws(amend({ note: " " }), /note is empty/);
});

test("the plan has no hook row: nothing runs before a write or at Stop for it", () => {
  assert.equal("tool.before" in PACK_ROWS, false);
  assert.deepEqual(allRows().filter((r) => r.id.startsWith("plan.")), []);
});

test("typed plan lines are claimed on both hosts (never captured); status and submit go to the model, approve and snooze get one line", async () => {
  const h = (await packTypedHandlers()).find((x) => x.name === "plan-typed");
  for (const [host, form] of [["claude", "/agent-daemon-memory:plan"], ["codex", "$agent-daemon-memory-plan"]]) {
    const run = (rest) => h.run({ host, input: { prompt: `${form}${rest}` } });
    for (const rest of ["", " status", " submit", " approve abcde-12345", " snooze"]) assert.equal(h.match(`${form}${rest}`, host), true, rest);
    for (const rest of ["", " status", " submit"]) assert.equal(await run(rest), null, rest);
    for (const rest of [" approve abcde-12345 no-review", " APPROVE", " snooze"]) {
      const out = await run(rest);
      assert.deepEqual(Object.keys(out), ["context"], "nothing blocks the prompt");
      assert.match(out.context, /Carry on/);
    }
  }
  assert.equal(parsePlanCommand("/plan status", "claude"), null, "the host's own command is not ours");
});
