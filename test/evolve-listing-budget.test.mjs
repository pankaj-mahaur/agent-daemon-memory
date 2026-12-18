// packs-2 E3: the skills the wrap-up creates share a combined 1,500-character listing budget (name + description + when_to_use, what a host puts in
// the model's context). A new skill that would go over is refused with "retire or merge one first", at submit and at apply. A skill that is gone
// (retired, undone, deleted) gives its room back; a skill the user wrote is not counted at all.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { storedNewSkill, writeUserSkill } from "../testkit/generated-skills.mjs";
import { GENERATED_LISTING_BUDGET, budgetProblem, generatedSkills, listingChars } from "../src/packs/evolve/budget.mjs";
import { runBeforeApply } from "../src/wrapup/apply.mjs";

const world = makeWorld({ prefix: "ad-listbudget-" });
after(() => world.cleanup());
const P = world.project;
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const words = (n, seed) => Array.from({ length: n }, (_, i) => `w${seed}x${String(i).padStart(4, "0")}`).join(" ");
/** A description of about `n` characters of words no other skill shares. */
const desc = (n, seed) => `Use when ${words(Math.ceil(n / 8), seed)}`.slice(0, n);
const draft = (name, description) => ({ kind: "skill-new", title: `new skill ${name}`, evidence: ev, target: name, body: `---\nname: ${name}\ndescription: ${description}\n---\nSteps.\n` });
const problem = (name, description, now = Date.now()) => budgetProblem({ cwd: P, env: process.env, p: draft(name, description), now });

beforeEach(async () => {
  await world.reset();
});

test("the budget is 1,500 characters, counted as name + description + when_to_use", () => {
  assert.equal(GENERATED_LISTING_BUDGET, 1500);
  assert.equal(listingChars("---\nname: abc\ndescription: hello there\nwhen_to_use: now\n---\nbody"), "abc".length + "hello there".length + "now".length);
  assert.equal(listingChars("---\ndescription: hello there\n---\nbody", "folder"), "folder".length + "hello there".length, "the folder name when the front matter has none");
});

test("generated skills that fit leave room; one that would go over is refused with the plain instruction", () => {
  storedNewSkill(world, "gen-a", { description: desc(440, "a") });
  storedNewSkill(world, "gen-b", { description: desc(440, "b") });
  const used = generatedSkills({ cwd: P, env: process.env }).reduce((n, s) => n + s.chars, 0);
  assert.ok(used > 880 && used < 900, `${used} used`);
  assert.equal(problem("gen-c", desc(400, "c")), null, "fits");
  const why = problem("gen-c", desc(700, "c"));
  assert.match(why, /share 1500 characters of the skill listing \(\d+ used by 2, this one needs \d+\): retire or merge one first/);
});

test("exactly at the budget passes, one character over does not", () => {
  storedNewSkill(world, "gen-a", { description: desc(600, "a") });
  const used = generatedSkills({ cwd: P, env: process.env })[0].chars;
  const room = GENERATED_LISTING_BUDGET - used;
  const name = "gen-b";
  assert.equal(problem(name, desc(room - name.length, "b")), null);
  assert.match(problem(name, desc(room - name.length + 1, "b")), /retire or merge one first/);
});

test("a skill the user wrote is not counted, and a skill that is gone gives its room back", () => {
  writeUserSkill(world, "handwritten", desc(900, "h"));
  assert.deepEqual(generatedSkills({ cwd: P, env: process.env }), [], "no applied proposal made it");
  const a = storedNewSkill(world, "gen-a", { description: desc(700, "a") });
  storedNewSkill(world, "gen-b", { description: desc(700, "b") });
  assert.match(problem("gen-c", desc(300, "c")), /retire or merge one first/);
  fs.rmSync(path.dirname(path.join(world.claudeDir, "skills", "gen-a", "SKILL.md")), { recursive: true, force: true });
  assert.equal(problem("gen-c", desc(300, "c")), null, "retired: its room is back");
  assert.ok(a.id);
});

test("only applied proposals make a skill generated: a pending one, an undone one and a rewritten edit do not", () => {
  storedNewSkill(world, "gen-pending", { description: desc(900, "p"), status: "pending" });
  storedNewSkill(world, "gen-undone", { description: desc(900, "u"), status: "undone" });
  storedNewSkill(world, "gen-edit", { description: desc(900, "e"), kind: "skill-update" });
  assert.deepEqual(generatedSkills({ cwd: P, env: process.env }), []);
  assert.equal(problem("gen-new", desc(1200, "n")), null);
});

test("a draft that is already an edit adds no skill: the budget does not judge it", () => {
  storedNewSkill(world, "gen-a", { description: desc(1300, "a") });
  assert.equal(budgetProblem({ cwd: P, env: process.env, p: { kind: "skill-update", target: "gen-a", edits: [], append: "x" }, now: Date.now() }), null);
});

test("submit refuses a new skill over the budget, and stores one inside it", async () => {
  storedNewSkill(world, "gen-a", { description: desc(700, "a") });
  storedNewSkill(world, "gen-b", { description: desc(700, "b") });
  const over = await submitVia(world, [draft("gen-c", desc(300, "c"))]);
  assert.equal(over.records.length, 0);
  assert.match(over.line, /retire or merge one first/);
  fs.rmSync(path.join(world.claudeDir, "skills", "gen-b"), { recursive: true, force: true });
  const ok = await submitVia(world, [draft("gen-c", desc(300, "c"))]);
  assert.equal(ok.records.length, 1, ok.line);
});

test("apply checks again, on what is there now: a skill added to the budget after submit blocks the apply", async () => {
  const sub = await submitVia(world, [draft("gen-c", desc(700, "c"))]);
  assert.equal(sub.records.length, 1, sub.line);
  const p = sub.records[0];
  const ctx = { cwd: P, id: p.id, p, scope: "user", env: process.env, now: Date.now() };
  assert.equal(await runBeforeApply(ctx), null);
  storedNewSkill(world, "gen-a", { description: desc(700, "a") });
  storedNewSkill(world, "gen-b", { description: desc(400, "b") });
  const r = await runBeforeApply(ctx);
  assert.equal(r?.ok, false);
  assert.match(r.why, /retire or merge one first/);
});

test("a generated skill is matched on name and scope: a same-named skill the user wrote in the other folder is not counted", () => {
  // the user skill folder holds "gen-a" (written by storedNewSkill), but the applied proposal says it was applied to the project
  storedNewSkill(world, "gen-a", { description: desc(1400, "a"), appliedScope: "project" });
  assert.deepEqual(generatedSkills({ cwd: P, env: process.env }), [], "applied to the project: the user-folder skill is somebody else's");
  assert.equal(problem("gen-c", desc(900, "c")), null);
});

test("a skill applied to the user folder counts there; a record with no scope (made before it was recorded) matches either", () => {
  storedNewSkill(world, "gen-a", { description: desc(700, "a"), appliedScope: "user" });
  storedNewSkill(world, "gen-b", { description: desc(700, "b") });
  const g = generatedSkills({ cwd: P, env: process.env });
  assert.deepEqual(g.map((s) => [s.name, s.scope]).sort(), [["gen-a", "user"], ["gen-b", "user"]]);
  assert.match(problem("gen-c", desc(300, "c")), /retire or merge one first/);
});
