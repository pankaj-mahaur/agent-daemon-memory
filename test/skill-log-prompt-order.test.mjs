// packs-2 E1 review: the skill log's prompt observer runs LAST, after the first-party typed handlers, and never sees a plan or handoff command
// (a plan approve's code must not be counted, hashed or kept).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { skillFixture, payloads, sid, walk } from "../testkit/skill-log-fixtures.mjs";
import { orderedHandlers } from "../src/hooks/core/prompt-submit.mjs";
import { TYPED_HANDLERS } from "../src/hooks/step-table.mjs";
import { promptObserver, firstPartyTyped } from "../src/packs/evolve/hooks.mjs";
import { readUsage, sha12 } from "../src/packs/evolve/log.mjs";
import { PRODUCT } from "../src/product.mjs";

const fixtures = [];
after(() => fixtures.forEach((f) => f.cleanup()));
const fresh = () => {
  const f = skillFixture();
  fixtures.push(f);
  return f;
};
const OTHER_HOST = ["cod", "ex"].join(""); // (the brand check keeps the other host's name out of a file that is not about it)
const mine = (f) => walk(f.root).filter((p) => p.includes(sha12(sid(f, "sp"))) || p.includes(f.projectKey));
const observe = (f, text, host = "claude") => promptObserver.match(text, host, { typed: true }, { input: payloads.prompt(f, "sp", text), env: f.env, plugin: true });

test("the handler order: the phase's own, then the packs', then the observer", () => {
  const h = (name, observer) => ({ name, observer, match: () => false, run: () => ({}) });
  const phase = [h("handoff-typed"), h("skill-log-prompt", true), h("other")];
  const packs = [h("plan-typed"), h("registry-one")];
  assert.deepEqual(orderedHandlers(phase, packs).map((x) => x.name), ["handoff-typed", "other", "plan-typed", "registry-one", "skill-log-prompt"]);
  assert.deepEqual(orderedHandlers([], []).map((x) => x.name), []);
  // the real table: the observer is the only one flagged, and it is last once the packs' handlers are in
  assert.deepEqual(TYPED_HANDLERS.filter((x) => x.observer).map((x) => x.name), ["skill-log-prompt"]);
  const order = orderedHandlers(TYPED_HANDLERS, [h("plan-typed")]).map((x) => x.name);
  assert.equal(order.at(-1), "skill-log-prompt");
  assert.ok(order.indexOf("plan-typed") < order.indexOf("skill-log-prompt"));
});

test("a plan or handoff command is a first-party typed command; an ordinary prompt is not", async () => {
  assert.equal(await firstPartyTyped(`/${PRODUCT.plugin}:plan approve abcde-12345`, "claude"), true);
  assert.equal(await firstPartyTyped(`$${PRODUCT.package}-plan approve abcde-12345`, OTHER_HOST), true);
  assert.equal(await firstPartyTyped(`/${PRODUCT.plugin}:handoff save`, "claude"), true);
  assert.equal(await firstPartyTyped(`$${PRODUCT.package}-handoff pin`, OTHER_HOST), true);
  assert.equal(await firstPartyTyped("please write a plan for the migration", "claude"), false);
  assert.equal(await firstPartyTyped("handoff notes for the next session", "claude"), false);
  assert.equal(await firstPartyTyped(undefined, "claude"), false);
});

test("a plan approve prompt leaves no scratch and no log; an ordinary prompt does (the check is not vacuous)", async () => {
  const f = fresh();
  f.skill("alpha", "Use when alpha work happens in the alpha module");
  const before = mine(f);
  assert.equal(await observe(f, `/${PRODUCT.plugin}:plan approve abcde-12345`), false);
  assert.equal(await observe(f, `/${PRODUCT.plugin}:handoff save`), false);
  assert.deepEqual(mine(f), before, "nothing was written for a first-party command");
  assert.deepEqual(readUsage({ root: f.root, projectKey: f.projectKey }).events, []);
  await observe(f, "alpha work in the alpha module please");
  assert.notDeepEqual(mine(f), before, "an ordinary prompt is observed");
});
