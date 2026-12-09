// The wrap-up kind registry (plugin-packs-2, P0.3): every hardcoded kind switch is a row of one registry, and the existing
// kinds behave as they did. The set-equality checks below pin the kinds, their data and the model-facing schema text byte for
// byte; a pack adds a kind through its own index file without touching the shared wrap-up modules.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { KINDS, KIND_NAMES, NOT_BUILT, SLOTS, slotOf, augmentsFor, schemaLines, registerKindsForTest, tierOf, batchable, textOnly } from "../src/wrapup/kinds.mjs";
import { SCHEMA_TEXT, schemaText, validateProposal } from "../src/wrapup/schema.mjs";
import { contentFlags, skillRisks } from "../src/wrapup/screen.mjs";
import { detail } from "../src/wrapup/review.mjs";
import { resolveTarget, proposalKey } from "../src/wrapup/submit.mjs";
import "../src/wrapup/apply.mjs";
import "../src/wrapup/targets.mjs";

// The kinds as they were before the registry: name -> [tier, family, needs, label].
const OLD = {
  "skill-new": ["C", "skill", "body", "new skill"],
  "skill-update": ["C", "skill", "edits", "skill edit"],
  "skill-lesson": ["C", "skill", "append", "skill lesson"],
  "doc-update": ["B", "doc", "edits", "doc edit"],
  "doc-new": ["B", "doc", "body", "new doc"],
  learning: ["A", "learning", "text", "note"],
  handoff: ["A", "handoff", "body", "handoff"],
  "test-gap": ["A", "test-gap", "text", "test gap"],
  "skill-retire": ["C", "skill", "retire", "skill retire"],
  "rule-suggest": ["C", "rule", "rule", "rule"],
  "memory-file": ["C", "memory", "text", "memory file"],
  "recurring-mistake": ["A", "learning", "ref", "recurring mistake"],
  "memory-stale": ["A", "memory", "ref", "stale note"],
  "backlog-item": ["A", "backlog", "text", "backlog item"],
  "eval-case": ["B", "eval", "eval", "eval case"],
  "setup-hint": ["-", "hint", "text", "setup hint"],
};
const sorted = (a) => [...a].sort();

test("the kinds are the same set, in the same order, with the same data", () => {
  assert.deepEqual([...KIND_NAMES], Object.keys(OLD));
  assert.deepEqual(sorted(Object.keys(KINDS)), sorted(Object.keys(OLD)));
  assert.deepEqual([...NOT_BUILT], ["guard-rule", "skill-merge", "correction"]);
  for (const [k, [tier, family, needs, label]] of Object.entries(OLD)) assert.deepEqual({ tier: KINDS[k].tier, family: KINDS[k].family, needs: KINDS[k].needs, label: KINDS[k].label }, { tier, family, needs, label }, k);
  // The flags the old code read from lists of kind names.
  const flagged = (flag) => sorted(KIND_NAMES.filter((k) => KINDS[k][flag]));
  assert.deepEqual(flagged("appendOnly"), ["backlog-item", "rule-suggest"]);
  assert.deepEqual(flagged("noSupersede"), ["backlog-item", "memory-file", "rule-suggest", "setup-hint"]);
  assert.deepEqual(flagged("refTarget"), ["memory-stale", "recurring-mistake"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].evidence === false)), ["handoff", "setup-hint", "test-gap"]);
  assert.deepEqual(flagged("steers"), ["memory-file", "rule-suggest", "skill-lesson", "skill-new", "skill-retire", "skill-update"]);
  assert.deepEqual(flagged("writesMemory"), ["learning", "memory-file", "recurring-mistake"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].keyBy === "new")), ["doc-new", "skill-new"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].keyBy === "target")), ["eval-case", "memory-stale", "recurring-mistake", "skill-retire"]);
  assert.deepEqual(KIND_NAMES.map((k) => [tierOf(k), batchable(k), textOnly(k)]), Object.values(OLD).map(([t]) => [t, t === "A" || t === "B", t === "-"]));
});

test("a name that is not a kind is not found, whatever Object.prototype holds", () => {
  for (const k of ["toString", "constructor", "__proto__", "hasOwnProperty", "nope"]) {
    assert.equal(KINDS[k], undefined, k);
    assert.equal(validateProposal({ kind: k, title: "t", text: "twelve chars" }).ok, false);
  }
});

test("the schema text the model sees is byte-identical, and is assembled from the rows", () => {
  const golden = fs.readFileSync(new URL("./fixtures/wrapup/schema-text.golden.txt", import.meta.url), "utf8");
  assert.equal(SCHEMA_TEXT, golden);
  assert.equal(schemaText(), golden);
  assert.equal(schemaLines().length, KIND_NAMES.length);
  for (const k of KIND_NAMES) assert.ok(KINDS[k].schemaText.trim().startsWith(`${k}:`), k);
});

test("every core kind has an apply function, and the kinds that carry their own logic have the slots the old switches had", () => {
  for (const k of KIND_NAMES) assert.equal(typeof slotOf(k, "apply"), "function", `${k} apply`);
  const has = (slot) => sorted(KIND_NAMES.filter((k) => slotOf(k, slot) !== undefined));
  assert.deepEqual(has("resolve"), sorted(["skill-retire", "rule-suggest", "memory-file", "recurring-mistake", "memory-stale", "backlog-item", "eval-case", "skill-new", "skill-update", "skill-lesson", "doc-new", "doc-update"]));
  assert.deepEqual(has("validate"), ["handoff"]);
  assert.deepEqual(has("normalize"), sorted(["learning", "memory-file", "backlog-item"]));
  assert.deepEqual(has("screen"), sorted(["skill-new", "skill-update", "skill-lesson", "skill-retire"]));
  assert.deepEqual(has("render"), sorted(["skill-retire", "rule-suggest", "memory-file", "recurring-mistake", "memory-stale"]));
  assert.deepEqual(has("undo"), ["backlog-item", "memory-file", "rule-suggest"]);
  assert.equal(slotOf("rule-suggest", "undo").strictSig, true);
  assert.equal(slotOf("memory-file", "undo").strictSig, true);
  assert.equal(slotOf("backlog-item", "undo").strictSig, undefined);
  assert.ok(SLOTS.includes("target"));
  // A kind with no file to hash passes through resolve with a null base.
  const p = { kind: "test-gap", title: "t", text: "twelve chars here", evidence: [] };
  assert.deepEqual(resolveTarget({ cwd: ".", p, inv: [], env: {}, cfg: undefined }), { ok: true, p: { ...p, base_sha256: null } });
});

test("existing kinds validate as before", () => {
  const base = { title: "A title", why: "w", confidence: 0.8, evidence: ["q"] };
  const v = (o) => validateProposal({ ...base, ...o });
  assert.equal(v({ kind: "handoff", body: "state" }).ok, true);
  assert.equal(v({ kind: "handoff", body: "state", target: "ignored" }).p.target, undefined);
  assert.equal(v({ kind: "handoff" }).why, "no body");
  assert.equal(v({ kind: "learning", text: "a lasting sentence", type: "nonsense" }).p.type, "pattern");
  assert.equal(v({ kind: "learning", text: "a lasting sentence", type: "gotcha" }).p.type, "gotcha");
  assert.equal(v({ kind: "memory-file", text: "a lasting sentence", type: "x" }).p.type, "decision");
  assert.equal(v({ kind: "backlog-item", text: "later:   add   a thing" }).p.text, "later: add a thing");
  assert.equal(v({ kind: "skill-new", target: "Bad Name", body: "x" }).ok, false);
  assert.equal(v({ kind: "guard-rule", text: "twelve chars here" }).why, "guard-rule proposals aren't supported yet");
  assert.equal(skillRisks({ kind: "skill-update", edits: [{ old: "a", new: "allowed-tools: Bash" }] }).join(), "allowed-tools");
  assert.deepEqual(skillRisks({ kind: "doc-update", append: "allowed-tools: Bash" }), []);
  assert.equal(detail({ kind: "skill-retire", scope: "user" }), "moved to an archive, not deleted (user skill)");
});

test("a pack's kind row is validated, resolved, screened, rendered and keyed through the registry alone", () => {
  const row = {
    name: "pack-note",
    tier: "A",
    family: "packnote",
    needs: "text",
    label: "pack note",
    counts: "other",
    schemaText: ` pack-note:    "text": "<one line>"`,
    normalize: (p) => {
      p.text = p.text.toUpperCase();
    },
    resolve: ({ p }) => ({ ok: true, p: { ...p, base_sha256: null, via: "pack" } }),
    render: { detail: (p) => `pack says ${p.text}`, view: () => ["extra line"] },
    screen: (p) => ({ risks: p.text.includes("RISKY") ? ["power"] : [], flags: [] }),
    apply: () => ({ ok: true, text: "done", ops: [] }),
    keyBy: "target",
  };
  const off = registerKindsForTest([row]);
  try {
    assert.equal(KIND_NAMES.at(-1), "pack-note");
    assert.equal(Object.isFrozen(KINDS), true);
    assert.ok(schemaText().includes(` pack-note:    "text": "<one line>"}\nRules:`), "the new kind is the last schema line and carries the closing brace");
    assert.ok(schemaText().includes("one of skill-new | skill-update"));
    const v = validateProposal({ kind: "pack-note", title: "t", text: "a risky pack line" });
    assert.equal(v.ok, true);
    assert.equal(v.p.text, "A RISKY PACK LINE");
    assert.equal(resolveTarget({ cwd: ".", p: v.p, inv: [], env: {}, cfg: undefined }).p.via, "pack");
    assert.equal(detail(v.p), "pack says A RISKY PACK LINE");
    assert.deepEqual(contentFlags(v.p).filter((f) => f.includes("power")), ["a skill that adds power"]);
    assert.equal(typeof slotOf("pack-note", "apply"), "function");
    assert.equal(proposalKey({ ...v.p, target: "x" }) !== null, true);
  } finally {
    off();
  }
  assert.equal(KINDS["pack-note"], undefined);
  assert.equal(schemaText(), SCHEMA_TEXT);
});

test("an augment row adds a check before the proposal is stored, and a step after it is applied", () => {
  const off = registerKindsForTest([
    {
      augment: ["doc-new", "doc-update"],
      validate: (p) => (/FORBIDDEN/.test(p.body ?? p.append ?? "") ? { ok: false, why: "the augment refused it" } : null),
      resolve: (ctx, r) => (r.ok ? { ...r, p: { ...r.p, augmented: true } } : r),
      afterApply: () => ({ ok: true, text: "x", ops: [] }),
    },
  ]);
  try {
    const mk = (body) => validateProposal({ kind: "doc-new", title: "t", target: "docs/a.md", body });
    assert.equal(mk("fine").ok, true);
    assert.deepEqual(mk("FORBIDDEN text"), { ok: false, why: "the augment refused it" });
    assert.equal(validateProposal({ kind: "learning", title: "t", text: "FORBIDDEN text here" }).ok, true, "only the named kinds");
    assert.equal(augmentsFor("doc-new", "afterApply").length, 1);
    assert.equal(augmentsFor("learning", "afterApply").length, 0);
    assert.equal(augmentsFor("doc-update", "resolve").length, 1);
  } finally {
    off();
  }
  assert.equal(augmentsFor("doc-new", "validate").length, 0);
});
