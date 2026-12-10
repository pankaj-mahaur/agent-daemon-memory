// packs-2 E1: miss candidates and corrections. A miss is logged only when a prompt scores high against a skill's description AND nothing
// fired for that turn; the judgement happens at the next prompt (a fire in between cancels it). A correction within 3 turns of a fire is a
// `corr` line for that skill. A typed /skill is a fire, never a miss. The prompt hook only reads the index.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { promptObserver, refreshTail, skillLogStep } from "../src/packs/evolve/hooks.mjs";
import { readUsage } from "../src/packs/evolve/log.mjs";
import { HIGH_AT, isHigh, promptScore, promptTokens, skillTokens } from "../src/packs/trigger-score.mjs";

const fixtures = [];
const setup = async () => {
  const f = skillFixture();
  fixtures.push(f);
  f.skill("debug-triage", "Use when investigating a bug, unexpected behavior, empty data, blank screen, weird console error or a crash report");
  f.skill("db-migrations", "Database schema and migration discipline. Use when adding migration files, changing columns or tables");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  return f;
};
after(() => fixtures.forEach((f) => f.cleanup()));
const say = (f, text, session = "m1") => promptObserver.match(text, "claude", { typed: true }, { input: payloads.prompt(f, session, text), env: f.env, plugin: true, now: Date.now() });
const log = (f) => readUsage({ root: f.root, projectKey: f.projectKey }).events;
const MISSING = "there is a blank screen and a weird console error, I am investigating the bug and the crash";

test("the scorer: a high prompt needs enough shared words and a prompt of enough words", () => {
  const s = skillTokens({ name: "debug-triage", description: "Use when investigating a bug, blank screen, console error" });
  const hit = promptScore(promptTokens(MISSING), s);
  assert.ok(hit.shared >= 3 && hit.score >= HIGH_AT);
  assert.equal(isHigh(hit, promptTokens(MISSING).length), true);
  const weak = promptScore(promptTokens("fix the bug"), s);
  assert.equal(isHigh(weak, 2), false);
  assert.deepEqual(promptScore([], s), { score: 0, shared: 0 });
});

test("a high-scoring prompt with no fire is a miss, judged at the next prompt", async () => {
  const f = await setup();
  await say(f, MISSING);
  assert.deepEqual(log(f), [], "nothing is judged yet: the turn is not over");
  await say(f, "ok thanks for that, now something else entirely different");
  const ev = log(f);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].k, "miss");
  assert.equal(ev[0].skill, "debug-triage");
  assert.ok(ev[0].score >= HIGH_AT && ev[0].score <= 1);
  assert.match(ev[0].h, /^[0-9a-f]{12}$/);
  assert.equal(ev[0].x, undefined, "no text");
});

test("a fire in the turn cancels the candidate: it is not a miss", async () => {
  const f = await setup();
  await say(f, MISSING);
  await skillLogStep({ input: payloads.skillTool(f, "m1", "debug-triage"), host: "claude", env: f.env });
  await say(f, "ok thanks for that, now something else entirely different");
  assert.deepEqual(log(f).map((e) => e.k), ["fire"]);
});

test("a low score, a short prompt and a typed /skill give no candidate", async () => {
  const f = await setup();
  await say(f, "fix the bug in data");
  await say(f, "/debug-triage the blank screen and the console error crash");
  await say(f, "hello there my friend how are you doing today");
  await say(f, "one more turn to judge the last one");
  assert.deepEqual(log(f), []);
});

test("not typed prompts (a scheduled wake-up) are not counted, and an ad-only install (no plugin entry) judges nothing", async () => {
  const f = await setup();
  await promptObserver.match(MISSING, "claude", { typed: false }, { input: payloads.prompt(f, "m1", MISSING), env: f.env, plugin: true });
  await promptObserver.match(MISSING, "claude", { typed: true }, { input: payloads.prompt(f, "m1", MISSING), env: f.env, plugin: false });
  await say(f, "ok thanks for that, now something else entirely different");
  assert.deepEqual(log(f), []);
});

test("a correction within 3 turns of a fire is a corr line for that skill; after 3 turns it is not", async () => {
  const f = await setup();
  await say(f, "please look at the first thing for me now");
  await skillLogStep({ input: payloads.skillTool(f, "m1", "db-migrations"), host: "claude", env: f.env });
  await say(f, "No, that's wrong. Actually we use pnpm, not npm. Don't use npm here.");
  const corr = log(f).filter((e) => e.k === "corr");
  assert.deepEqual(corr.map((e) => e.skill), ["db-migrations"]);
  assert.equal(corr[0].n, 2);
  // 4 turns later the same words are not about that fire
  const g = await setup();
  await say(g, "first turn here we go", "m2");
  await skillLogStep({ input: payloads.skillTool(g, "m2", "db-migrations"), host: "claude", env: g.env });
  for (const t of ["second turn of the work", "third turn of the work", "fourth turn of the work"]) await say(g, t, "m2");
  await say(g, "No, that's wrong. Actually we use pnpm, not npm. Don't use npm here.", "m2");
  assert.deepEqual(log(g).filter((e) => e.k === "corr"), []);
});

test("Codex: a typed $name is a fire; the same prompt seen twice within 3 s counts once", async () => {
  const f = await setup();
  const ctx = { input: payloads.prompt(f, "c1", "$debug-triage look at this"), env: f.env, plugin: false };
  await promptObserver.match("$debug-triage look at this", "codex", { typed: true }, ctx);
  await promptObserver.match("$debug-triage look at this", "codex", { typed: true }, ctx);
  const ev = log(f);
  assert.deepEqual(ev.map((e) => [e.k, e.skill, e.src]), [["fire", "debug-triage", "slash"]]);
  const other = { input: payloads.prompt(f, "c2", "$PATH is wrong here"), env: f.env, plugin: false };
  await promptObserver.match("$PATH is wrong here", "codex", { typed: true }, other);
  assert.equal(log(f).length, 1, "a $word that is no indexed skill is not a fire");
});

test("the observer never claims a prompt and never throws", async () => {
  const f = await setup();
  assert.equal(await promptObserver.match("anything", "claude", { typed: true }, { input: payloads.prompt(f, "m1", "anything"), env: f.env, plugin: true }), false);
  assert.equal(await promptObserver.match(undefined, "claude", undefined, undefined), false);
  assert.equal(await promptObserver.match("x", "claude", { typed: true }, { input: null, env: null, plugin: true }), false);
});
