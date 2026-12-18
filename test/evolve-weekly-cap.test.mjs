// packs-2 E3: at most 3 new skills are applied in any 7 days. Counted from the applied `skill-new` proposals (an edit, a pending, a rejected or an
// undone one is not a new skill), refused at submit with the plain reason and again at apply, which is the one that decides.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { DAY, storedNewSkill, uniqueDescription } from "../testkit/generated-skills.mjs";
import { MAX_NEW_SKILLS_PER_WEEK, budgetProblem, newThisWeek } from "../src/packs/evolve/budget.mjs";
import { runBeforeApply } from "../src/wrapup/apply.mjs";

const world = makeWorld({ prefix: "ad-weeklycap-" });
after(() => world.cleanup());
const P = world.project;
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const draft = (name) => ({ kind: "skill-new", title: `new skill ${name}`, evidence: ev, target: name, body: `---\nname: ${name}\ndescription: ${uniqueDescription(name)}\n---\nSteps.\n` });
const problem = (name, now = Date.now()) => budgetProblem({ cwd: P, env: process.env, p: draft(name), now });

beforeEach(async () => {
  await world.reset();
});

test("the cap is 3 new skills in a week", () => {
  assert.equal(MAX_NEW_SKILLS_PER_WEEK, 3);
});

test("two this week leave room for a third; three this week refuse the fourth, with the count in the reason", () => {
  storedNewSkill(world, "one", { daysAgo: 1 });
  storedNewSkill(world, "two", { daysAgo: 2 });
  assert.equal(newThisWeek(P), 2);
  assert.equal(problem("three"), null);
  storedNewSkill(world, "three", { daysAgo: 3 });
  assert.equal(newThisWeek(P), 3);
  assert.match(problem("four"), /at most 3 new skills are added in a week and 3 were already/);
});

test("the window is 7 days: a skill applied exactly 7 days ago, or earlier, does not count", () => {
  storedNewSkill(world, "old-a", { daysAgo: 7 });
  storedNewSkill(world, "old-b", { daysAgo: 8 });
  storedNewSkill(world, "old-c", { daysAgo: 30 });
  storedNewSkill(world, "fresh", { daysAgo: 6.9 });
  assert.equal(newThisWeek(P), 1);
  assert.equal(problem("next"), null);
  // and the week moves on: 5 days later, the old one has left the window too
  assert.equal(newThisWeek(P, Date.now() + 5 * DAY), 0);
});

test("only an applied new skill counts: not an edit, a pending, a rejected or an undone one", () => {
  storedNewSkill(world, "e1", { daysAgo: 1, kind: "skill-update" });
  storedNewSkill(world, "p1", { daysAgo: 1, status: "pending" });
  storedNewSkill(world, "r1", { daysAgo: 1, status: "rejected" });
  storedNewSkill(world, "u1", { daysAgo: 1, status: "undone" });
  assert.equal(newThisWeek(P), 0);
  assert.equal(problem("next"), null);
});

test("the cap counts a skill that is no longer there (retired later): it is about how fast, not how many", () => {
  storedNewSkill(world, "a", { daysAgo: 1, skill: false });
  storedNewSkill(world, "b", { daysAgo: 1, skill: false });
  storedNewSkill(world, "c", { daysAgo: 1, skill: false });
  assert.match(problem("d"), /3 were already/);
});

test("submit refuses a fourth new skill and keeps the first three", async () => {
  storedNewSkill(world, "one", { daysAgo: 1 });
  storedNewSkill(world, "two", { daysAgo: 2 });
  const ok = await submitVia(world, [draft("three")]);
  assert.equal(ok.records.length, 1, ok.line);
  storedNewSkill(world, "three", { daysAgo: 0 });
  const over = await submitVia(world, [draft("four")]);
  assert.equal(over.records.length, 0);
  assert.match(over.line, /at most 3 new skills are added in a week/);
});

test("apply decides: a proposal that was fine at submit is refused when the week filled up since", async () => {
  const sub = await submitVia(world, [draft("late")]);
  assert.equal(sub.records.length, 1, sub.line);
  const p = sub.records[0];
  const ctx = { cwd: P, id: p.id, p, scope: "user", env: process.env, now: Date.now() };
  assert.equal(await runBeforeApply(ctx), null);
  storedNewSkill(world, "one", { daysAgo: 1 });
  storedNewSkill(world, "two", { daysAgo: 1 });
  storedNewSkill(world, "three", { daysAgo: 1 });
  const r = await runBeforeApply(ctx);
  assert.equal(r?.ok, false);
  assert.match(r.why, /at most 3 new skills/);
});

test("the clock is the apply's own: a record dated in the far future does not count toward the week", () => {
  storedNewSkill(world, "future", { daysAgo: -400 });
  assert.equal(newThisWeek(P), 0);
});
