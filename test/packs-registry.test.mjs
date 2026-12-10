// The four pack index stubs and the registry that reads them (plugin-packs-2, P0.3): shared code names no pack, a pack's row is
// checked when it is added, and a bad row fails loudly instead of half-registering.

import { test } from "node:test";
import assert from "node:assert/strict";
import { PACKS, PACK_FIELDS, fromPacks } from "../src/packs/registry.mjs";
import { KIND_NAMES, registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { PACK_TOOLS, TOOLS, RECORD_TOOLS, WRAPUP_TOOLS, buildPackTools } from "../src/mcp/tools.mjs";

test("four packs, each exporting every field as a list; the plan (PL1), handoff (H1) and map (M1) and evolve (E1, E1L) packs fill some", () => {
  assert.deepEqual(PACKS.map((p) => p.name), ["plan", "handoff", "map", "evolve"]);
  assert.deepEqual([...PACK_FIELDS], ["steps", "typedHandlers", "typed", "tools", "kinds", "briefBlocks", "sessionLines", "skills", "stores"]);
  for (const p of PACKS) for (const f of PACK_FIELDS) assert.ok(Array.isArray(p[f]), `${p.name}.${f}`);
  // one line per pack, so a pack's part adds its own line and none of the others'
  const filled = {
    plan: ["typed", "tools", "sessionLines", "skills"],
    handoff: ["tools", "kinds", "sessionLines"],
    map: ["typed", "tools", "kinds", "sessionLines", "skills"],
    evolve: ["steps", "tools", "kinds", "briefBlocks", "sessionLines"],
  };
  for (const p of PACKS) for (const f of PACK_FIELDS) if (!(filled[p.name] ?? []).includes(f)) assert.deepEqual(p[f], [], `${p.name}.${f}`);
  const of = (pack, f) => fromPacks(f).filter((x) => x.pack === pack).map((x) => x.item);
  assert.deepEqual(of("plan", "typed").map((x) => x.command), ["plan"]);
  assert.deepEqual(of("plan", "tools").map((x) => x.def.name), ["plan_get", "plan_write"]);
  assert.deepEqual(of("plan", "sessionLines").map((x) => x.slot), ["plan"]);
  assert.deepEqual(of("plan", "skills").map((x) => x.name), ["plan-change", "plan-write", "plan-track"]);
  assert.deepEqual(of("handoff", "tools").map((x) => x.def.name), ["handoff_get", "handoff_propose"]);
  assert.equal(of("handoff", "kinds").length, 1);
  assert.deepEqual(of("handoff", "sessionLines").map((x) => x.slot), ["handoff"]);
  assert.deepEqual(of("map", "typed").map((x) => x.command), ["map"]);
  assert.deepEqual(of("map", "tools").map((x) => x.def.name), ["map_get"]);
  assert.deepEqual(of("map", "sessionLines").map((x) => x.slot), ["map"]);
  assert.deepEqual(of("map", "skills").map((x) => x.name), ["map-write"]);
  assert.deepEqual(of("map", "kinds").map((x) => x.augment), [["doc-new", "doc-update"]]);
  // (the evolve pack's registrations are also named in test/skill-log-install.test.mjs)
  assert.deepEqual(of("evolve", "steps"), ["skill-log", "skill-log-prompt", "skill-index-refresh"]);
  assert.deepEqual(of("evolve", "tools").map((x) => x.def.name), ["skills_insights"]);
  assert.deepEqual(of("evolve", "sessionLines").map((x) => x.slot), ["notice"]);
  assert.equal(of("evolve", "kinds").length, 1, "evolve (E1L) adds the augment row for skill-new, skill-update and skill-lesson");
  assert.deepEqual(of("evolve", "briefBlocks").map((x) => x.name), ["evolve"]);
  for (const f of ["typedHandlers", "stores"]) assert.deepEqual(fromPacks(f), []);
  assert.throws(() => fromPacks("nope"), /unknown field/);
  assert.equal(Object.isFrozen(PACKS), true);
});

test("the handoff pack replaces a core kind: the registry still holds exactly the sixteen kinds", () => {
  assert.equal(KIND_NAMES.length, 16);
});

const row = (o = {}) => ({ name: "pk-one", tier: "A", family: "pk", needs: "text", label: "pk one", counts: "other", schemaText: ` pk-one: "text"`, ...o });

test("a malformed pack row is refused, and nothing of it stays registered", () => {
  const before = [...KIND_NAMES];
  const bad = [
    [row({ name: "learning" }), /taken/],
    [row({ name: "guard-rule" }), /taken/],
    [row({ name: "Bad Name" }), /lower-case/],
    [row({ tier: "Z" }), /tier/],
    [row({ needs: "nope" }), /needs/],
    [row({ counts: undefined }), /counts/],
    [row({ counts: "many" }), /counts/],
    [row({ schemaText: "" }), /schemaText/],
    [row({ label: undefined }), /label/],
    [row({ surprise: 1 }), /unknown field surprise/],
    [row({ apply: "not a function" }), /apply has the wrong type/],
    [row({ render: () => 1 }), /render has the wrong type/],
    [{ augment: ["no-such-kind"], validate: () => null }, /unknown kind/],
  ];
  for (const [r, re] of bad) assert.throws(() => registerKindsForTest([r]), re, JSON.stringify(r).slice(0, 60));
  assert.deepEqual([...KIND_NAMES], before);
  // The two rows of one batch cannot share a name either.
  assert.throws(() => registerKindsForTest([row(), row()]), /taken/);
  assert.deepEqual([...KIND_NAMES], before);
});

test("a good row registers, and registerKindsForTest takes it out again", () => {
  const off = registerKindsForTest([row({ validate: () => ({ ok: true, p: {} }), needs: undefined })]);
  assert.ok(KIND_NAMES.includes("pk-one"));
  off();
  assert.ok(!KIND_NAMES.includes("pk-one"));
});

test("an augment row is held to the same strictness as a kind row", () => {
  const before = [...KIND_NAMES];
  const f = () => null;
  const bad = [
    [{ augment: ["doc-new"] }, /no function/],
    [{ augment: ["doc-new"], validate: "nope" }, /validate has the wrong type/],
    [{ augment: ["doc-new"], resolve: f, surprise: 1 }, /unknown field surprise/],
    [{ augment: ["doc-new"], resolve: f, name: "x" }, /unknown field name/],
    [{ augment: ["doc-new"], afterApply: {} }, /afterApply has the wrong type/],
    [{ augment: [], validate: f }, /one to sixteen/],
    [{ augment: Array(17).fill("doc-new"), validate: f }, /one to sixteen/],
    [{ augment: [7], validate: f }, /unknown kind/],
    [{ augment: ["doc-new", "ghost"], validate: f }, /unknown kind "ghost"/],
    [{ augment: ["toString"], validate: f }, /unknown kind/],
  ];
  for (const [r, re] of bad) assert.throws(() => registerKindsForTest([r]), re, JSON.stringify(r).slice(0, 60));
  assert.deepEqual([...KIND_NAMES], before);
  assert.doesNotThrow(() => registerKindsForTest([{ augment: ["doc-new"], afterApply: f }])());
});

test("a pack tool may not take a core tool's name or another pack tool's: the build throws", () => {
  const core = [...TOOLS, ...RECORD_TOOLS, ...WRAPUP_TOOLS].map((t) => t.name);
  const row = (pack, name) => ({ pack, item: { def: { name }, call: () => "" } });
  assert.deepEqual(buildPackTools([row("a", "a_get"), row("b", "b_get")], core).map((d) => d.name), ["a_get", "b_get"]);
  assert.throws(() => buildPackTools([row("a", "memory_search")], core), /pack a: tool "memory_search" collides with another tool/);
  assert.throws(() => buildPackTools([row("a", "wrapup_brief")], core), /collides/);
  assert.throws(() => buildPackTools([row("a", "x_get"), row("b", "x_get")], core), /pack b: tool "x_get" collides/);
  // the shipped packs pass their own guard (it ran when tools.mjs loaded)
  assert.deepEqual(PACK_TOOLS.map((d) => d.name), fromPacks("tools").map((x) => x.item.def.name));
});
