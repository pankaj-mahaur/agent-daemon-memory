// H1: the `handoff` wrap-up kind is the v2 notes body (packs/handoff/kind.mjs replaces the core row). The older free-text body is refused with a
// reason; the model is told the v2 shape; the review shows the notes; nothing writes the old markdown file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, KIND_NAMES, batchable, tierOf } from "../src/wrapup/kinds.mjs";
import { SCHEMA_TEXT, schemaText, validateProposal } from "../src/wrapup/schema.mjs";
import { detail } from "../src/wrapup/review.mjs";
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../src/ad-root.mjs";
import { AGENT_SEAL_PURPOSE, sealAgent } from "../src/security/agent-seal.mjs";
import { notesOfProposal } from "../src/packs/handoff/kind.mjs";

const base = { kind: "handoff", title: "where I stopped", why: "the session ends mid-change", confidence: 0.7 };
const NOTES = { next_action: "wire the retry in billing/export.js", blockers: ["flaky fixture"], decisions: ["use the stream API"], dead_ends: ["the batch endpoint times out"] };
const v = (extra) => validateProposal({ ...base, ...extra });

test("the registry's handoff row is the pack's: tier A, counts toward the non-learning cap, same place in the kind order", () => {
  assert.equal(KINDS.handoff.replaces, true);
  assert.equal(KINDS.handoff.counts, "other");
  assert.equal(tierOf("handoff"), "A");
  assert.equal(batchable("handoff"), true);
  assert.equal(KIND_NAMES.indexOf("handoff"), 6, "it keeps the core kind's place");
  assert.equal(typeof KINDS.handoff.apply, "function");
});

test("free-text (legacy) bodies are refused with the reason", () => {
  for (const body of ["state: halfway through the export\nnext: finish it\nfiles: a.js", "# Handoff\n\nDid things.", "{not json", "[]", "\"text\""]) {
    const r = v({ body });
    assert.equal(r.ok, false, body);
    assert.match(r.why, /no longer accepted|notes object/);
  }
  assert.equal(v({}).why, "no body");
  assert.equal(v({ body: "   " }).why, "no body");
});

test("the v2 notes body (a JSON string, or a notes object) is accepted and stored as canonical JSON", () => {
  const a = v({ body: JSON.stringify(NOTES) });
  assert.equal(a.ok, true);
  assert.deepEqual(JSON.parse(a.p.body), NOTES);
  const b = v({ notes: NOTES });
  assert.equal(b.ok, true);
  assert.equal(b.p.body, a.p.body);
});

test("limits are enforced, not repaired: no next_action, too long, too many, unknown field, wrong types", () => {
  assert.match(v({ body: JSON.stringify({ blockers: ["x"] }) }).why, /next_action/);
  assert.match(v({ body: JSON.stringify({ next_action: "x".repeat(201) }) }).why, /over 200/);
  assert.match(v({ body: JSON.stringify({ next_action: "x", blockers: Array(6).fill("b") }) }).why, /blockers/);
  assert.match(v({ body: JSON.stringify({ next_action: "x", dead_ends: Array(4).fill("d") }) }).why, /dead_ends/);
  assert.match(v({ body: JSON.stringify({ next_action: "x", commands: ["rm -rf /"] }) }).why, /unknown field/);
  assert.match(v({ body: JSON.stringify({ next_action: 5 }) }).why, /text/);
  assert.equal(notesOfProposal({ body: JSON.stringify({ next_action: "x", blockers: [1] }) }).ok, false);
});

test("the model is told the v2 shape, once, with no old wording", () => {
  assert.equal(SCHEMA_TEXT, schemaText());
  const line = SCHEMA_TEXT.split("\n").find((l) => l.trim().startsWith("handoff:"));
  assert.match(line, /next_action/);
  assert.match(line, /dead_ends/);
  assert.equal(/state, next action, open questions, files touched/.test(SCHEMA_TEXT), false);
});

test("the review line shows the next action, not a JSON blob", () => {
  const ok = v({ body: JSON.stringify(NOTES) });
  assert.equal(detail(ok.p), "next: wire the retry in billing/export.js");
  assert.ok(KINDS.handoff.render.view(ok.p, { clean: (t) => String(t) }).some((l) => l.startsWith("decision: use the stream API")));
});

test("a proposal may carry the place it was made, only with the plugin's seal; a model-written bound is refused", () => {
  const root = adRoot();
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  const bound = sealAgent({ branchHash: "a".repeat(32), commonDirHash: "b".repeat(32) }, AGENT_SEAL_PURPOSE.handoffBound, { root, bind: "bound" });
  const ok = v({ notes: { ...NOTES, bound } });
  assert.equal(ok.ok, true, ok.why);
  assert.deepEqual(JSON.parse(ok.p.body).bound, bound);
  assert.deepEqual(notesOfProposal({ body: ok.p.body }).bound, bound);
  assert.equal(notesOfProposal({ body: ok.p.body }).notes.next_action, NOTES.next_action, "bound is not a note");
  assert.equal(notesOfProposal({ body: JSON.stringify(NOTES) }).bound, null, "an unbound proposal stays valid");
  // a model cannot write one: no seal, a forged seal, a seal over other hashes
  assert.match(v({ notes: { ...NOTES, bound: { branchHash: "a".repeat(32), commonDirHash: "b".repeat(32) } } }).why, /plugin's seal|plugin's handoff_propose/);
  assert.match(v({ notes: { ...NOTES, bound: { ...bound, mac: "0".repeat(64) } } }).why, /plugin's seal/);
  assert.match(v({ notes: { ...NOTES, bound: { ...bound, branchHash: "c".repeat(32) } } }).why, /plugin's seal/);
  assert.match(v({ notes: { ...NOTES, bound: { branchHash: "not a hash" } } }).why, /bound/);
  assert.match(v({ notes: { ...NOTES, bound: "x" } }).why, /bound/);
});

test("a bound made on a detached HEAD verifies (null branch hash), and the review says when a proposal is unbound", () => {
  const root = adRoot();
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  const bound = sealAgent({ branchHash: null, commonDirHash: "b".repeat(32) }, AGENT_SEAL_PURPOSE.handoffBound, { root, bind: "bound" });
  const ok = v({ notes: { ...NOTES, bound } });
  assert.equal(ok.ok, true, ok.why);
  assert.equal(notesOfProposal({ body: ok.p.body }).bound.branchHash, null, "the null is kept, so the apply side compares it");
  const view = (p) => KINDS.handoff.render.view(p, { clean: (t) => String(t) });
  assert.equal(view(ok.p).some((l) => /^unbound:/.test(l)), false);
  const unbound = v({ body: JSON.stringify(NOTES) });
  assert.ok(view(unbound.p).some((l) => /^unbound: the branch is not checked/.test(l)));
});
