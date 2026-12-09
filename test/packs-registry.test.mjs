// The four pack index stubs and the registry that reads them (plugin-packs-2, P0.3): shared code names no pack, a pack's row is
// checked when it is added, and a bad row fails loudly instead of half-registering.

import { test } from "node:test";
import assert from "node:assert/strict";
import { PACKS, PACK_FIELDS, fromPacks } from "../src/packs/registry.mjs";
import { KIND_NAMES, registerKindsForTest } from "../src/wrapup/kinds.mjs";

test("four packs, each exporting every field as a list (the evolve pack's registrations are named in test/skill-log-install.test.mjs)", () => {
  assert.deepEqual(PACKS.map((p) => p.name), ["plan", "handoff", "map", "evolve"]);
  assert.deepEqual([...PACK_FIELDS], ["steps", "typedHandlers", "typed", "tools", "kinds", "briefBlocks", "sessionLines", "skills", "stores"]);
  for (const p of PACKS) for (const f of PACK_FIELDS) assert.ok(Array.isArray(p[f]), `${p.name}.${f}`);
  // The packs that have not landed yet are still empty; evolve (E1) registers its steps, its tool and its notice line.
  for (const p of PACKS.filter((x) => ["plan", "handoff", "map"].includes(x.name))) for (const f of PACK_FIELDS) assert.deepEqual(p[f], [], `${p.name}.${f}`);
  assert.deepEqual(fromPacks("steps").map((x) => x.item), ["skill-log", "skill-log-prompt", "skill-index-refresh"]);
  assert.deepEqual(fromPacks("tools").map((x) => x.item.name), ["skills_insights"]);
  assert.throws(() => fromPacks("nope"), /unknown field/);
  assert.equal(Object.isFrozen(PACKS), true);
});

test("with the stubs empty, the registry holds exactly the sixteen core kinds", () => {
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
