// A drafted skill against the catalog: at 0.70 or more it becomes a suggestion to adopt the reviewed item, at 0.45 to
// 0.70 it stays new and names it; and a new doc made from a catalog template keeps that template's headings.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ABOUT, STEPS, EVIDENCE, adopt, catalogWorld, draft } from "../testkit/catalog-wrapup.mjs";
import { submitVia } from "../testkit/wrapup-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { validateProposal, SCHEMA_TEXT } from "../src/wrapup/schema.mjs";
import { viewText } from "../src/wrapup/review.mjs";
import { recordRejected, updateProposal } from "../src/wrapup/store.mjs";
import { proposalKey } from "../src/wrapup/submit.mjs";
import { configPath } from "../src/wrapup/config.mjs";
import { draftOverlap } from "../src/packs/catalog/overlap.mjs";
import { applyInstall } from "../src/catalog/runtime/install.mjs";
import { installContext } from "../src/catalog/runtime/installed.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";

const { world, project: P, plugin } = catalogWorld("ad-catalog-bridge-");

beforeEach(async () => {
  process.env.CLAUDE_PLUGIN_ROOT = plugin;
  await world.reset();
  fs.rmSync(path.join(P, ".claude"), { recursive: true, force: true });
  for (const f of ["catalog-base", "ledger-catalog.json"]) fs.rmSync(path.join(world.root, "memory", f), { recursive: true, force: true });
});

const one = async (p) => {
  const r = await submitVia(world, [p]);
  return { line: r.line, rec: r.records[0] };
};
const NEAR = { steps: "Phone the haulier, print the docket, sweep the yard, lock the gate." };
const textOf = (d) => ({ name: d.target, description: `Use when ${ABOUT}.`, body: d.body.split("---\n").at(-1) });

test("the score is the shared one: the closest reviewed item, its version and how alike", () => {
  const hit = draftOverlap(textOf(draft("tally")), { env: process.env });
  assert.deepEqual([hit.id, hit.version], ["crate-count", 1]);
  assert.ok(hit.score >= 0.7, String(hit.score));
  const near = draftOverlap(textOf(draft("tally", NEAR)), { env: process.env });
  assert.ok(near.score >= 0.45 && near.score < 0.7, String(near.score));
  assert.equal(draftOverlap({ name: "x", description: "Use when tuning a piano.", body: "Turn the pin." }, { env: process.env })?.score ?? 0, 0);
});

test("no data, or too slow, is no score", () => {
  assert.equal(draftOverlap(textOf(draft("tally")), { env: {}, open: () => { throw new Error("damaged"); } }), null);
  let t = 0;
  assert.equal(draftOverlap(textOf(draft("tally")), { env: process.env, now: () => (t += 200) }), null);
});

test("0.70 or more against an item that is not installed: the draft becomes an adoption, without its body or quotes", async () => {
  const { line, rec } = await one(draft("tally-crates"));
  assert.ok(rec, line);
  assert.deepEqual([rec.kind, rec.item, rec.version, rec.scope, rec.as, rec.flagged, rec.body], ["catalog-adopt", "crate-count", 1, "project", "tally-crates", false, undefined]);
  assert.equal(rec.why, "the same count was done by hand again");
  assert.deepEqual(rec.evidence, []);
  assert.match(line, /catalog adapt crate-count/);
  assert.match(viewText(rec, { cwd: P }), /catalog adapt crate-count/);
});

test("the reason carried over is cut to 240 characters", async () => {
  const { line, rec } = await one(draft("tally-crates", { why: "again ".repeat(60) }));
  assert.equal(rec?.kind, "catalog-adopt", line);
  assert.ok(rec.why.length > 230 && rec.why.length <= 240, String(rec.why.length));
});

test("0.45 to 0.70 stays a new skill and names the closest item", async () => {
  const { line, rec } = await one(draft("tally-crates", NEAR));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.catalog_near.id, "crate-count");
  assert.match(viewText(rec, { cwd: P }), /closest catalog item: crate-count/);
});

test("an unrelated draft carries no note", async () => {
  const { line, rec } = await one(draft("tune-piano", { about: "tuning an upright piano", steps: "Turn the pin, check the fork." }));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.catalog_near, undefined);
});

test("an installed item keeps the old rule: the draft becomes an edit of the installed skill", async () => {
  await applyInstall(installContext({ index: openCatalog(), cwd: P }), { ids: ["crate-count"] });
  const { line, rec } = await one(draft("tally-crates"));
  assert.equal(rec?.kind, "skill-update", line);
  assert.equal(rec.target, "crate-count");
});

test("the kind switched off: the draft stays, with the note", async () => {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ mode: "auto", off: ["catalog-adopt"], exclude: [], backlog: {} }));
  const { line, rec } = await one(draft("tally-crates"));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.catalog_near.id, "crate-count");
});

test("the packs off, or no catalog data: the draft is stored as it always was", async () => {
  const file = writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  try {
    const { line, rec } = await one(draft("tally-crates"));
    assert.equal(rec?.kind, "skill-new", line);
    assert.equal(rec.catalog_near, undefined);
  } finally {
    fs.rmSync(file, { force: true });
  }
  await world.reset();
  delete process.env.CLAUDE_PLUGIN_ROOT;
  const { line, rec } = await one(draft("tally-crates"));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.catalog_near, undefined);
});

/* ---- doc-new with a template ---- */

const note = (body, over = {}) => ({ kind: "doc-new", title: "Harvest of the west row", why: "we picked today", target: "docs/harvest-west.md", body, template: "harvest-note", evidence: EVIDENCE, ...over });
const FULL = "# Harvest\n\n## Context\n\nPlums.\n\n## Decision\n\nPick earlier.\n\n## Follow up 3 May\n\nThe grower.\n";

test("the schema line of doc-new names the optional template", () => {
  assert.match(SCHEMA_TEXT.split("\n").find((l) => l.trim().startsWith("doc-new:")), /"template"/);
});

test("a template id is kept when every ## heading of the template is there", async () => {
  const { line, rec } = await one(note(FULL));
  assert.equal(rec?.kind, "doc-new", line);
  assert.equal(rec.template, "harvest-note");
});

test("a missing heading, one only inside a code fence, an unknown id or an item that is no template is refused", async () => {
  for (const [p, re] of [
    [note(FULL.replace("## Decision", "### Decision")), /lacks headings of template harvest-note: ## Decision/],
    [note(FULL.replace("## Decision\n\nPick earlier.", "```\n## Decision\n```")), /## Decision/],
    [note(FULL, { template: "no-such-note" }), /no template no-such-note/],
    [note(FULL, { template: "crate-count" }), /no template crate-count/],
    [note(FULL, { template: "../x" }), /template id/],
  ]) {
    const r = validateProposal(p);
    assert.equal(r.ok, false, p.template);
    assert.match(r.why, re);
  }
});

test("no template field, or the packs off: a new doc is judged as before", () => {
  assert.equal(validateProposal(note("# Short\n", { template: undefined })).ok, true);
  const file = writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  try {
    const r = validateProposal(note("# Short\n"));
    assert.equal(r.ok, true, r.why);
    assert.equal(r.p.template, undefined);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("an adoption that was said no to leaves a later draft of the user's as a new skill", async () => {
  const first = await one(adopt());
  assert.ok(first.rec, first.line);
  recordRejected(P, proposalKey(first.rec));
  updateProposal(P, first.rec.id, { status: "rejected" });
  const { line, rec } = await one(draft("my-crate-count"));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.catalog_near.id, "crate-count");
});

test("with one adoption already waiting, a second draft stays a new skill", async () => {
  assert.equal((await one(draft("tally-crates"))).rec?.kind, "catalog-adopt");
  const { line, rec } = await one(draft("night-shift-tally"));
  assert.equal(rec?.kind, "skill-new", line);
  assert.equal(rec.target, "night-shift-tally");
});
