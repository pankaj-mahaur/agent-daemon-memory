// packs-2 E4 / plan section 8: the final counts, asserted in one place so a later change that spends a slot has to say so. The packs add 15 of the
// plugin's 15 typed commands (no spare: arguments, not commands), 6 new MCP tools, one model-invocable router (the plan's), and a fixed set of typed-only
// skills. The skill listing budget is in skill-listing-budget.test.mjs; the tool list golden is in tools-list.test.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMANDS, PACK_COMMANDS } from "../src/memory-install/command-skills.mjs";
import { fromPacks } from "../src/packs/registry.mjs";
import { packRouters, packSkills } from "../src/packs/skills.mjs";
import { PACK_SETTING_KEYS } from "../src/packs/settings.mjs";

test("15 typed commands of 15: no spare, and the packs add exactly plan and map to the core thirteen", () => {
  assert.equal(COMMANDS.length, 15);
  assert.deepEqual([...PACK_COMMANDS].sort(), ["map", "plan"]);
  assert.equal(new Set(COMMANDS).size, COMMANDS.length, "no command twice");
  assert.ok(!COMMANDS.includes("skill-evolve"), "web research is a typed-only skill, not a 16th command");
});

test("6 new tools, and these are they", () => {
  const names = fromPacks("tools").map(({ item }) => item.def.name).sort();
  assert.deepEqual(names, ["handoff_get", "handoff_propose", "map_get", "plan_get", "plan_write", "skills_insights"]);
  for (const { item } of fromPacks("tools")) {
    assert.equal(item.def.inputSchema.additionalProperties, false, `${item.def.name}: a closed schema`);
    assert.equal(typeof item.call, "function");
  }
});

test("two model-invocable routers (the plan's and the catalog's); every other pack skill is typed only", () => {
  assert.deepEqual(packRouters(), ["plan-change", "catalog-guide"]);
  const typed = packSkills().filter((s) => !s.router).map((s) => `${s.pack}:${s.name}`).sort();
  assert.deepEqual(typed, ["catalog:catalog-find", "catalog:catalog-install", "evolve:skill-evolve", "map:map-write", "plan:plan-review", "plan:plan-track", "plan:plan-write"]);
});

test("the switches the packs add are the eleven the docs list, and web research is one of them (a loosening)", () => {
  assert.deepEqual([...PACK_SETTING_KEYS].sort(), ["catalog.serve", "evolve.log", "evolve.research", "guide.files", "guide.inject", "guide.moments", "guide.tools", "handoff.draft", "handoff.inject", "map.inject", "packs.enabled"]);
});

test("the evolve pack's registrations are the final ones: three hook steps, the one tool, the one brief block, five augment rows, one typed skill", () => {
  const of = (field) => fromPacks(field).filter((x) => x.pack === "evolve").map((x) => x.item);
  assert.deepEqual(of("steps"), ["skill-log", "skill-log-prompt", "skill-index-refresh"]);
  assert.deepEqual(of("tools").map((t) => t.def.name), ["skills_insights"]);
  assert.deepEqual(of("briefBlocks").map((b) => b.name), ["evolve"]);
  assert.equal(of("kinds").length, 5);
  assert.deepEqual(of("skills").map((s) => s.name), ["skill-evolve"]);
  assert.deepEqual(of("typed"), []);
});
