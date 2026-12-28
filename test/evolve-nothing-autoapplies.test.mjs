// packs-2 E4 / plan 5.3: nothing the evolve pack does applies a change. It can refuse a proposal, stamp a report into one, show the reviewer a line;
// it cannot write a skill, retire one, or accept one. Applying is the user's own review command (the review token), and the evolve code reaches
// neither the apply engine, the review, the token service, nor the submit path (it reads the proposal store, E1L's lesson items, and may not add to it or change it: see the names test). And the only evolve files that write anything write to the
// ad root (the log, its scratch state, the evidence, the notice, the sealed eval sets and their purge), never to a skill folder or the repository.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVOLVE = path.join(REPO, "src", "packs", "evolve");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * Every project file reachable from `entry` by a relative import (static or dynamic). The pack registry is a seam, not a dependency: it loads
 * every pack's index (the handoff pack's review step among them), so the walk stops at it, and at the wrap-up's kind table that reads it.
 */
const SEAMS = new Set(["src/packs/registry.mjs"]);
function graph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  if (SEAMS.has(path.relative(REPO, entry).split(path.sep).join("/"))) return seen;
  const src = strip(fs.readFileSync(entry, "utf8"));
  for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g)) {
    const f = path.resolve(path.dirname(entry), m[1]);
    if (fs.existsSync(f)) graph(f, seen);
  }
  return seen;
}

const ENTRIES = ["index.mjs", "kinds.mjs", "gate.mjs", "budget.mjs", "research.mjs", "retire.mjs", "sources.mjs", "block.mjs", "evidence.mjs", "hooks.mjs", "tools.mjs", "cli.mjs", "insights.mjs", "evalset.mjs", "regress.mjs"].map((f) => path.join(EVOLVE, f));
const rel = (f) => path.relative(REPO, f).split(path.sep).join("/");

test("no evolve module reaches the apply engine, the review, the review-token service or the submit path", () => {
  const all = new Set();
  for (const e of ENTRIES) graph(e, all);
  const names = [...all].map(rel);
  assert.ok(names.length > 30, `${names.length} files reached`);
  for (const forbidden of ["src/wrapup/apply.mjs", "src/wrapup/review.mjs", "src/memory/review-service.mjs", "src/wrapup/submit.mjs", "src/wrapup/places.mjs", "src/wrapup/targets.mjs"]) {
    assert.ok(!names.includes(forbidden), `${forbidden} is reachable from the evolve pack: ${names.filter((n) => n.includes(path.basename(forbidden))).join(", ")}`);
  }
});

test("no evolve module names an apply, undo, reject, store or token operation", () => {
  for (const f of fs.readdirSync(EVOLVE).filter((n) => n.endsWith(".mjs"))) {
    const text = strip(fs.readFileSync(path.join(EVOLVE, f), "utf8"));
    assert.doesNotMatch(text, /\b(?:applyProposal|undoProposal|undoRecord|rejectProposal|addProposal|updateProposal|runWrapupReview|reviewToken|sealAccepted|writeInside|replaceMemoryFile|moveDir)\b/, `src/packs/evolve/${f}`);
  }
});

test("the evolve files that write are the ones that write to the ad root, and the list is closed: a new writer is a conscious change", () => {
  const WRITE = /\b(?:writeFileSync|appendFileSync|renameSync|rmSync|unlinkSync|copyFileSync|mkdirSync|writeSync|writeTextInside|writeRecord|writeJson|symlinkSync|truncateSync)\b/;
  const writers = fs.readdirSync(EVOLVE).filter((n) => n.endsWith(".mjs") && WRITE.test(strip(fs.readFileSync(path.join(EVOLVE, n), "utf8")))).sort();
  assert.deepEqual(writers, ["evalpurge.mjs", "evalset.mjs", "evidence-store.mjs", "log.mjs", "notice.mjs", "state.mjs"]);
  // none of them takes a skill folder or the repository as a place to write: their targets are built from the ad root
  for (const n of writers) {
    const text = strip(fs.readFileSync(path.join(EVOLVE, n), "utf8"));
    assert.doesNotMatch(text, /\.claude[\\/"'`]|skillsDir|projectSkillsDir|userSkillsDir|claudeConfigDir/, `src/packs/evolve/${n} names a skill folder`);
  }
});

test("the new E4 modules (sources, research, retire, budget, gate, regress) write nothing at all", () => {
  for (const n of ["sources.mjs", "research.mjs", "retire.mjs", "budget.mjs", "gate.mjs", "regress.mjs"]) {
    const text = strip(fs.readFileSync(path.join(EVOLVE, n), "utf8"));
    assert.doesNotMatch(text, /\b(?:writeFileSync|appendFileSync|renameSync|rmSync|unlinkSync|copyFileSync|mkdirSync|writeSync|writeRecord|writeTextInside)\b/, n);
  }
});

test("the wrap-up's pack hooks can only refuse, stamp a named report, or add a sentence: none is handed the review token", () => {
  const src = strip(fs.readFileSync(path.join(REPO, "src", "wrapup", "apply.mjs"), "utf8"));
  // the token is taken out of what a pack's post-apply step gets
  assert.match(src, /const \{ token: _token, \.\.\.rest \} = ctx;/);
  assert.match(src, /await aug\(\{ \.\.\.rest, p: frozenCopy\(ctx\.p\) \}, frozenCopy\(r\)\)/);
  const before = src.slice(src.indexOf("export async function runBeforeApply"), src.indexOf("async function applyLocked"));
  assert.doesNotMatch(before, /token/, "a beforeApply check is handed no token");
});

test("the typed skill states the same: it proposes, the user applies", () => {
  const md = fs.readFileSync(path.join(REPO, "skills", "evolve", "skill-evolve", "SKILL.md"), "utf8");
  assert.match(md, /disable-model-invocation: true/);
  assert.match(md, /nothing was changed/i);
  assert.match(md, /the user reviews and applies in their own terminal/);
  assert.doesNotMatch(md.split("---")[1] ?? "", /WebFetch|Bash|Write|Edit/, "its allowed-tools hold only the three plugin tools");
});
