// The wrap-up kind registry (plugin-packs-2, P0.3): every hardcoded kind switch is a row of one registry, and the existing
// kinds behave as they did. The set-equality checks below pin the kinds, their data and the model-facing schema text byte for
// byte; a pack adds a kind through its own index file without touching the shared wrap-up modules.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KINDS, KIND_NAMES, NOT_BUILT, SLOTS, slotOf, augmentsFor, schemaLines, registerKindsForTest, tierOf, batchable, textOnly, kindsOfWord } from "../src/wrapup/kinds.mjs";
import { SCHEMA_TEXT, schemaText, validateProposal } from "../src/wrapup/schema.mjs";
import { contentFlags, skillRisks } from "../src/wrapup/screen.mjs";
import { detail } from "../src/wrapup/review.mjs";
import { resolveTarget, proposalKey } from "../src/wrapup/submit.mjs";
import { runAfterApply, undoRoot } from "../src/wrapup/apply.mjs";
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
  // Added since: the core retire of a rule, then the catalog pack's kind (its own validate, so no `needs`).
  "rule-retire": ["C", "rule", "text", "rule retire"],
  "catalog-adopt": ["C", "catalog", undefined, "adopt a catalog item"],
};
const sorted = (a) => [...a].sort();

test("the kinds are the same set, in the same order, with the same data", () => {
  assert.deepEqual([...KIND_NAMES], Object.keys(OLD));
  assert.deepEqual(sorted(Object.keys(KINDS)), sorted(Object.keys(OLD)));
  assert.deepEqual([...NOT_BUILT], ["guard-rule", "skill-merge", "correction"]);
  for (const [k, [tier, family, needs, label]] of Object.entries(OLD)) assert.deepEqual({ tier: KINDS[k].tier, family: KINDS[k].family, needs: KINDS[k].needs, label: KINDS[k].label }, { tier, family, needs, label }, k);
  // The flags the old code read from lists of kind names.
  const flagged = (flag) => sorted(KIND_NAMES.filter((k) => KINDS[k][flag]));
  assert.deepEqual(flagged("appendOnly"), ["backlog-item", "rule-retire", "rule-suggest"]);
  assert.deepEqual(flagged("noSupersede"), ["backlog-item", "memory-file", "rule-retire", "rule-suggest", "setup-hint"]);
  assert.deepEqual(flagged("refTarget"), ["memory-stale", "recurring-mistake"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].evidence === false)), ["catalog-adopt", "handoff", "setup-hint", "test-gap"]);
  assert.deepEqual(flagged("steers"), ["memory-file", "rule-retire", "rule-suggest", "skill-lesson", "skill-new", "skill-retire", "skill-update"]);
  assert.deepEqual(flagged("writesMemory"), ["learning", "memory-file", "recurring-mistake"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].keyBy === "new")), ["doc-new", "skill-new"]);
  assert.deepEqual(sorted(KIND_NAMES.filter((k) => KINDS[k].keyBy === "target")), ["catalog-adopt", "eval-case", "memory-stale", "recurring-mistake", "skill-retire"]);
  assert.deepEqual(KIND_NAMES.map((k) => [tierOf(k), batchable(k), textOnly(k)]), Object.values(OLD).map(([t]) => [t, t === "A" || t === "B", t === "-"]));
});

test("a name that is not a kind is not found, whatever Object.prototype holds", () => {
  for (const k of ["toString", "constructor", "__proto__", "hasOwnProperty", "nope"]) {
    assert.equal(KINDS[k], undefined, k);
    assert.equal(validateProposal({ kind: k, title: "t", text: "twelve chars" }).ok, false);
  }
});

test("the schema text the model sees is byte-identical, and is assembled from the rows", () => {
  // A Windows checkout may turn the fixture's line ends into CRLF (core.autocrlf); the schema text itself is LF.
  const golden = fs.readFileSync(new URL("./fixtures/wrapup/schema-text.golden.txt", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(SCHEMA_TEXT, golden);
  assert.equal(schemaText(), golden);
  assert.equal(schemaLines().length, KIND_NAMES.length);
  for (const k of KIND_NAMES) assert.ok(KINDS[k].schemaText.trim().startsWith(`${k}:`), k);
});

test("every core kind has an apply function, and the kinds that carry their own logic have the slots the old switches had", () => {
  for (const k of KIND_NAMES) assert.equal(typeof slotOf(k, "apply"), "function", `${k} apply`);
  const has = (slot) => sorted(KIND_NAMES.filter((k) => slotOf(k, slot) !== undefined));
  assert.deepEqual(has("resolve"), sorted(["skill-retire", "rule-suggest", "rule-retire", "catalog-adopt", "memory-file", "recurring-mistake", "memory-stale", "backlog-item", "eval-case", "skill-new", "skill-update", "skill-lesson", "doc-new", "doc-update"]));
  assert.deepEqual(has("validate"), ["catalog-adopt", "handoff", "rule-retire"]);
  assert.deepEqual(has("normalize"), sorted(["learning", "memory-file", "backlog-item"]));
  assert.deepEqual(has("screen"), sorted(["skill-new", "skill-update", "skill-lesson", "skill-retire"]));
  assert.deepEqual(has("render"), sorted(["handoff", "catalog-adopt", "skill-retire", "rule-suggest", "rule-retire", "memory-file", "recurring-mistake", "memory-stale"]));
  assert.deepEqual(has("undo"), ["backlog-item", "catalog-adopt", "handoff", "memory-file", "rule-retire", "rule-suggest"]);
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
  // (the handoff kind is the v2 notes body: test/handoff-no-legacy.test.mjs)
  assert.equal(v({ kind: "handoff", body: '{"next_action":"state"}' }).ok, true);
  assert.equal(v({ kind: "handoff", body: '{"next_action":"state"}', target: "ignored" }).p.target, undefined);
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
  // (the packs' own augment rows, the map's on the doc kinds, are counted before and after: the test row adds exactly one)
  const had = { newAfter: augmentsFor("doc-new", "afterApply").length, learnAfter: augmentsFor("learning", "afterApply").length, updResolve: augmentsFor("doc-update", "resolve").length };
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
    assert.equal(augmentsFor("doc-new", "afterApply").length, had.newAfter + 1);
    assert.equal(augmentsFor("learning", "afterApply").length, had.learnAfter);
    assert.equal(augmentsFor("doc-update", "resolve").length, had.updResolve + 1);
  } finally {
    off();
  }
  assert.equal(augmentsFor("doc-new", "validate").length, 0);
});

const withStderr = async (fn) => {
  const real = process.stderr.write;
  let seen = "";
  process.stderr.write = (c) => ((seen += c), true);
  try {
    return { result: await fn(), seen };
  } finally {
    process.stderr.write = real;
  }
};

test("an augment's validate gets a frozen copy and can only refuse; a throwing check refuses", () => {
  let got;
  const off = registerKindsForTest([
    {
      augment: ["doc-new"],
      validate: (p) => {
        got = p;
        p.target = ".git/config"; // frozen: this throws
      },
    },
  ]);
  try {
    const v = validateProposal({ kind: "doc-new", title: "t", target: "docs/a.md", body: "fine" });
    assert.deepEqual(v, { ok: false, why: "a check on this kind failed to run" });
    assert.equal(Object.isFrozen(got), true);
    assert.equal(Object.isFrozen(got.evidence), true);
  } finally {
    off();
  }
  const off2 = registerKindsForTest([{ augment: ["doc-new"], validate: () => ({ ok: true, p: { kind: "doc-new", target: ".git/config" } }) }]);
  try {
    const v = validateProposal({ kind: "doc-new", title: "t", target: "docs/a.md", body: "fine" });
    assert.equal(v.ok, true);
    assert.equal(v.p.target, "docs/a.md", "a returned proposal is ignored");
    assert.equal(Object.isFrozen(v.p), false, "the proposal the loop keeps is not the frozen copy");
  } finally {
    off2();
  }
});

test("an augment's resolve gets a frozen proposal and can only refuse; its changes and its errors do not pass", () => {
  const args = (p) => ({ cwd: ".", p, inv: [], env: {}, cfg: undefined });
  const p = { kind: "test-gap", title: "t", text: "twelve chars here", evidence: [] };
  let seen;
  const off = registerKindsForTest([{ augment: ["test-gap"], resolve: (ctx, r) => ((seen = [ctx.p, r.p]), { ok: true, p: { ...r.p, kind: "skill-new", target: ".git/config", body: "x" } }) }]);
  try {
    const r = resolveTarget(args(p));
    assert.equal(r.ok, true);
    assert.equal(r.p.kind, "test-gap", "a changed proposal is dropped");
    assert.equal(r.p.target, undefined);
    assert.equal(Object.isFrozen(r.p), false);
    assert.equal(Object.isFrozen(seen[0]) && Object.isFrozen(seen[1]), true);
  } finally {
    off();
  }
  const refuse = registerKindsForTest([{ augment: ["test-gap"], resolve: () => ({ ok: false, why: "no thanks" }) }]);
  try {
    assert.deepEqual(resolveTarget(args(p)), { ok: false, why: "no thanks" });
  } finally {
    refuse();
  }
  const boom = registerKindsForTest([{ augment: ["test-gap"], resolve: () => { throw new Error("bug in a pack"); } }]);
  try {
    assert.deepEqual(resolveTarget(args(p)), { ok: false, why: "a check on this kind failed to run" });
  } finally {
    boom();
  }
  // Another kind is untouched by an augment on this one.
  const other = registerKindsForTest([{ augment: ["doc-new"], resolve: () => ({ ok: false, why: "docs only" }) }]);
  try {
    assert.equal(resolveTarget(args(p)).ok, true);
  } finally {
    other();
  }
});

test("afterApply adds text only: ops, status and the proposal are out of its reach, and an error never fails an apply", async () => {
  const ops = [{ type: "create", path: "/x/a.md", after: "abc", display: "a doc" }];
  const ctx = { cwd: ".", id: "p1", p: { kind: "doc-new", target: "docs/a.md", title: "t" }, env: {}, now: 0 };
  const seen = [];
  const off = registerKindsForTest([
    {
      augment: ["doc-new"],
      afterApply: async (c, r) => {
        seen.push([Object.isFrozen(c.p), Object.isFrozen(r), Object.isFrozen(r.ops)]);
        return { ok: true, text: "  map lint:   ok  ", ops: [{ type: "create", path: "/etc/passwd" }], status: "applied", outdated: true };
      },
    },
    { augment: ["doc-new"], afterApply: () => { throw new Error("pack bug"); } },
    { augment: ["doc-new"], afterApply: () => ({ ok: false, why: "nope", text: "ignored" }) },
    { augment: ["doc-new"], afterApply: () => ({ ok: true, text: 42 }) },
    { augment: ["learning"], afterApply: () => ({ ok: true, text: "never for a doc" }) },
  ]);
  try {
    const { result, seen: err } = await withStderr(() => runAfterApply(ctx, { ok: true, text: "Wrote the doc.", ops }));
    assert.deepEqual(result, { ok: true, text: "Wrote the doc. map lint: ok", ops });
    assert.equal(result.ops, ops, "the very ops the undo record is made from");
    assert.deepEqual(seen, [[true, true, true]]);
    assert.match(err, /post-apply step for doc-new failed and was skipped \(pack bug\)/);
    assert.equal(ctx.p.title, "t");
  } finally {
    off();
  }
  const { result } = await withStderr(() => runAfterApply(ctx, { ok: true, text: "Wrote the doc.", ops }));
  assert.equal(result.text, "Wrote the doc.", "no augments registered: nothing changes");
});

test("the undo hooks of the core kinds keep the old order: project first (a rule may restore CLAUDE.md), then the kind's own place", () => {
  const rule = slotOf("rule-suggest", "undo");
  assert.equal(rule.strictSig, true);
  assert.equal(rule.allowRefused("CLAUDE.md"), true);
  assert.equal(rule.allowRefused("AGENTS.md"), true);
  assert.equal(rule.allowRefused("settings.json"), false);
  assert.equal(rule.allowRefused(".git/config"), false);
  assert.equal(slotOf("backlog-item", "undo").allowRefused, undefined);
  assert.equal(slotOf("memory-file", "undo").strictSig, true);
  assert.equal(typeof slotOf("memory-file", "undo").extraRoot, "function");
  assert.equal(typeof slotOf("memory-file", "undo").write, "function");
  // our own line comes out only when it is there exactly once
  assert.equal(slotOf("backlog-item", "undo").ourLine("a\nthe item\nb\n", { line: "the item" }), "a\nb\n");
  assert.equal(slotOf("backlog-item", "undo").ourLine("the item\nthe item\n", { line: "the item" }), null);
  assert.equal(slotOf("backlog-item", "undo").ourLine("a\n", { line: "the item" }), null);
  assert.equal(slotOf("backlog-item", "undo").ourLine("a\n", {}), null);
  assert.equal(slotOf("rule-suggest", "undo").ourLine("a\n", {}), null);
  // the project check comes first: a rule's record may restore CLAUDE.md at the root, no other kind's may
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "undo-root-")));
  try {
    fs.writeFileSync(path.join(dir, "CLAUDE.md"), "# r\n");
    fs.writeFileSync(path.join(dir, "notes.txt"), "n\n");
    assert.equal(undoRoot(dir, path.join(dir, "CLAUDE.md"), {}, "rule-suggest"), path.resolve(dir));
    assert.equal(undoRoot(dir, path.join(dir, "notes.txt"), {}, "rule-suggest"), path.resolve(dir));
    assert.equal(undoRoot(dir, path.join(dir, "notes.txt"), {}, "backlog-item"), path.resolve(dir));
    assert.equal(undoRoot(dir, path.join(dir, "notes.txt"), {}, null), path.resolve(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("kindsOfWord answers only for real words and kinds, whatever Object.prototype holds", () => {
  for (const w of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) assert.deepEqual(kindsOfWord(w), [], w);
  assert.deepEqual(kindsOfWord("notes"), ["learning", "recurring-mistake"]);
  assert.deepEqual(kindsOfWord("handoff"), ["handoff"]);
});
