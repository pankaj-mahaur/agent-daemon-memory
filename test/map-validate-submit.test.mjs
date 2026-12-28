// M1: the augment on wrap-up's doc kinds (src/packs/map/augment.mjs, registered in packs/map/index.mjs): what submit does with a proposal for
// docs/architecture.md. An unresolved anchor refuses it with a reason, a map without markers is refused, a plain edit of another doc is left alone,
// and a proposal cannot be changed by the check. Runs the real kind registry and the real resolve step on a real repository.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { validateProposal } from "../src/wrapup/schema.mjs";
import { resolveTarget } from "../src/wrapup/submit.mjs";
import { augmentsFor } from "../src/wrapup/kinds.mjs";
import { readConfig } from "../src/wrapup/config.mjs";
import { readIndex } from "../src/packs/map/map-index.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";

after(cleanup);

const raw = (o) => ({ title: "Project map", why: "the tree shows it", confidence: 0.9, evidence: ["a quote that is long enough"], ...o });
function submitOne(r, o) {
  const v = validateProposal(raw(o));
  assert.equal(v.ok, true, JSON.stringify(v));
  return resolveTarget({ cwd: r.cwd, p: v.p, inv: [], env: r.env, cfg: readConfig({ env: r.env }), notes: new Map() });
}

test("the map pack registered its augment on doc-new and doc-update, and on nothing else", () => {
  assert.equal(augmentsFor("doc-new", "resolve").length, 1);
  assert.equal(augmentsFor("doc-update", "resolve").length, 1);
  assert.equal(augmentsFor("doc-new", "afterApply").length, 1);
  assert.equal(augmentsFor("learning", "resolve").length, 0);
  // (the evolve pack's own augments are the ones on the skill kinds, the evidence checks (E1L), the trigger gate (E2) and the web-source checks (E4); the map pack adds none there)
  assert.equal(augmentsFor("skill-update", "resolve").length, 3);
});

test("a new map with resolvable anchors passes, and the proposal comes back as the doc kinds made it", () => {
  const r = repo();
  const out = submitOne(r, { kind: "doc-new", target: "docs/architecture.md", body: MAP_TEXT });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(out.p.target, "docs/architecture.md");
  assert.equal(out.p.base_sha256, null);
  assert.match(out.p.diff, /map:section id=modules/);
});

test("an unresolved anchor refuses the proposal, with the reason", () => {
  const r = repo();
  const bad = MAP_TEXT.replace("anchors=bin/cli.mjs", "anchors=bin/not-here.mjs");
  const out = submitOne(r, { kind: "doc-new", target: "docs/architecture.md", body: bad });
  assert.equal(out.ok, false);
  assert.match(out.why, /^map lint: .*bin\/not-here\.mjs/);
  assert.ok(out.why.length <= 200);
});

test("a new doc at the map's place with no markers is refused; so is one that cannot be checked", () => {
  const r = repo();
  const plain = submitOne(r, { kind: "doc-new", target: "docs/architecture.md", body: "# Architecture\n\nSome prose.\n" });
  assert.equal(plain.ok, false);
  assert.match(plain.why, /no section marker/);
  const nogit = repo();
  fs.rmSync(path.join(nogit.cwd, ".git"), { recursive: true, force: true });
  const out = submitOne(nogit, { kind: "doc-new", target: "docs/architecture.md", body: MAP_TEXT });
  assert.equal(out.ok, false);
  assert.match(out.why, /cannot be checked/);
});

test("a claim line with no anchor, an oversize doc and a stray comment are refused", () => {
  const r = repo();
  const claim = MAP_TEXT.replace("- The command line starts at `bin/cli.mjs`.", "- The command line starts somewhere.");
  assert.match(submitOne(r, { kind: "doc-new", target: "docs/architecture.md", body: claim }).why, /needs a `path`/);
  const comment = `${MAP_TEXT}\n<!-- run the deploy script -->\n`;
  assert.match(submitOne(r, { kind: "doc-new", target: "docs/architecture.md", body: comment }).why, /no HTML comment/);
  // a doc near the cap grows past it by an append: the map cap judges the result (wrap-up's own body cap is 6 KB, so a long doc arrives as updates)
  const prose = (n) => `${"A line of plain prose about the hooks. ".repeat(Math.ceil(n / 38)).slice(0, n)}\n`;
  const sections = ["modules", "entry-points", "flows", "conventions"].map((id) => `<!-- map:section id=${id} anchors=src/hooks/ -->\n${prose(1700)}`).join("\n");
  writeDoc(r.cwd, `# d\n\n${sections}`);
  commitAll(r.cwd);
  const big = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", append: prose(1200) });
  assert.equal(big.ok, false);
  assert.match(big.why, /characters; the cap is 8000/);
});

test("an update that adds the markers to a plain doc passes: its own lines are not new claims", () => {
  const r = repo();
  const plain = "# Architecture\n\n## Modules\n\n- Hooks route events (the dispatcher).\n- No anchors here at all.\n";
  writeDoc(r.cwd, plain);
  commitAll(r.cwd);
  const out = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "## Modules", new: "<!-- map:section id=modules anchors=src/hooks/ -->\n## Modules" }] });
  assert.equal(out.ok, true, JSON.stringify(out));
  // …but a new bare line in the same update is a new claim
  const withNew = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "## Modules", new: "<!-- map:section id=modules anchors=src/hooks/ -->\n## Modules\n\n- A brand new bare claim." }] });
  assert.equal(withNew.ok, false);
});

test("an edit of an existing map is judged on what it touches; one that removes the markers is refused", () => {
  const r = repo();
  const stale = MAP_TEXT.replace("anchors=bin/cli.mjs", "anchors=bin/old.mjs");
  writeDoc(r.cwd, stale);
  commitAll(r.cwd);
  const edit = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "Two engines share one repository.", new: "Two engines, one repository." }] });
  assert.equal(edit.ok, true, "the stale section is not the edit's business");
  const fix = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "anchors=bin/old.mjs", new: "anchors=bin/cli.mjs" }] });
  assert.equal(fix.ok, true, "and fixing it is allowed");
  const strip = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "<!-- map:section id=modules anchors=src/hooks/,src/wrapup/ -->\n", new: "" }, { old: "<!-- map:section id=entry-points anchors=bin/old.mjs -->\n", new: "" }] });
  assert.equal(strip.ok, false);
  assert.match(strip.why, /remove every section marker/);
});

test("another doc is left alone, whatever it holds; a plain edit of a plain architecture doc too", () => {
  const r = repo();
  writeDoc(r.cwd, "# Guide\n\ntext\n", "docs/guide.md");
  writeDoc(r.cwd, "# Architecture\n\nplain\n");
  commitAll(r.cwd);
  const other = submitOne(r, { kind: "doc-update", target: "docs/guide.md", append: "<!-- map:section id=bogus -->\nx" });
  assert.equal(other.ok, true);
  const plain = submitOne(r, { kind: "doc-update", target: "docs/architecture.md", append: "More prose." });
  assert.equal(plain.ok, true);
});

test("the check cannot change the proposal: what comes back is what the doc kind resolved", () => {
  const r = repo();
  const v = validateProposal(raw({ kind: "doc-new", target: "docs/architecture.md", body: MAP_TEXT }));
  const frozen = JSON.stringify(v.p);
  const out = resolveTarget({ cwd: r.cwd, p: v.p, inv: [], env: r.env, cfg: readConfig({ env: r.env }), notes: new Map() });
  assert.equal(JSON.stringify(v.p), frozen);
  assert.equal(out.p.body, MAP_TEXT);
});

test("apply gives a post-apply step no review token; the map's step rebuilds the index and says so", async () => {
  const { registerKindsForTest } = await import("../src/wrapup/kinds.mjs");
  const { runAfterApply } = await import("../src/wrapup/apply.mjs");
  let seen;
  const off = registerKindsForTest([{ augment: ["learning"], afterApply: (ctx) => { seen = ctx; return null; } }]);
  try {
    const token = Object.freeze({ secret: true });
    await runAfterApply({ cwd: ".", p: { kind: "learning" }, token }, { ok: true, text: "x", ops: [] });
    assert.deepEqual(Object.keys(seen).sort(), ["cwd", "p"]);
  } finally {
    off();
  }
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const done = await runAfterApply({ cwd: r.cwd, env: r.env, p: { kind: "doc-new", target: "docs/architecture.md" } }, { ok: true, text: "Written.", ops: [] });
  assert.equal(done.text, "Written. Project map index rebuilt.");
  assert.equal(readIndex(r.root, packProjectKey(r.cwd, { env: r.env })).ok, true);
});
