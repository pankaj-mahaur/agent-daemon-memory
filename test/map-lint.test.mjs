// M1: the map's format and lint (src/packs/map/{sections,lint}.mjs; plan 4.3): the markers, the caps, an unresolved anchor refusing, claim lines needing
// an anchor, and what an edit is judged on (only what it touches). Pure: the tracked files are a Map, so no git runs here (map-lint-git has the real one).

import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP_TEXT } from "../testkit/map-fixtures.mjs";
import { MAX_DOC_CHARS, MAX_SECTION_TOKENS, SECTION_IDS, claimLines, estTokens, parseMap, pathsInLine, renderMarker, sectionHash } from "../src/packs/map/sections.mjs";
import { lintMap, refusalReason } from "../src/packs/map/lint.mjs";
import { anchorPairs, resolveAnchor, unresolvedAnchors } from "../src/packs/map/tree.mjs";

const blob = (n) => String(n).padStart(40, "0");
const FILES = new Map(["src/hooks/dispatch.mjs", "src/hooks/routes.mjs", "src/wrapup/apply.mjs", "bin/cli.mjs", "README.md"].map((p, i) => [p, blob(i + 1)]));
const codes = (r) => r.problems.map((p) => p.code);
const sec = (id, anchors, body = "") => `<!-- map:section id=${id} anchors=${anchors} -->\n${body}\n`;

test("the five section ids and the caps are the plan's", () => {
  assert.deepEqual([...SECTION_IDS], ["modules", "entry-points", "flows", "conventions", "where-to-change"]);
  assert.equal(MAX_DOC_CHARS, 8000);
  assert.equal(MAX_SECTION_TOKENS, 600);
});

test("a well-formed map lints clean, and parses into its sections", () => {
  const r = lintMap(MAP_TEXT, { files: FILES });
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  const doc = parseMap(MAP_TEXT);
  assert.deepEqual(doc.sections.map((s) => s.id), ["modules", "entry-points"]);
  assert.deepEqual(doc.sections[0].anchors, ["src/hooks/", "src/wrapup/"]);
  assert.match(doc.preamble, /Demo architecture/);
  assert.equal(doc.sections[0].line, 3);
});

test("an unresolved anchor refuses, and the reason names the anchor and fits the wrap-up's 200 characters", () => {
  const text = MAP_TEXT.replace("anchors=bin/cli.mjs", "anchors=bin/gone.mjs,src/missing/");
  const r = lintMap(text, { files: FILES });
  assert.equal(r.ok, false);
  const p = r.problems.find((x) => x.code === "anchor-unresolved");
  assert.ok(p, JSON.stringify(r.problems));
  assert.deepEqual(p.anchors, ["bin/gone.mjs", "src/missing/"]);
  const why = refusalReason(r.problems);
  assert.match(why, /^map lint: .*bin\/gone\.mjs/);
  assert.ok(why.length <= 200, why.length);
  // a very long list is cut, not overflowing
  const many = Array.from({ length: 30 }, (_, i) => ({ code: "x", msg: `problem number ${i} with some words in it` }));
  assert.ok(refusalReason(many).length <= 200);
  assert.match(refusalReason(many), /\(\+\d+ more\)$/);
});

test("anchors cannot be checked without git: refused (the answer is no, not 'fine')", () => {
  const r = lintMap(MAP_TEXT, { files: null });
  assert.equal(r.ok, false);
  assert.ok(codes(r).includes("anchor-no-git"));
});

test("the size caps hold: the whole doc, and one section", () => {
  const long = MAP_TEXT + "x".repeat(MAX_DOC_CHARS);
  assert.ok(codes(lintMap(long, { files: FILES })).includes("doc-size"));
  const body = Array.from({ length: 80 }, (_, i) => `- Item ${i} says a fairly long thing about the hooks (\`src/hooks/dispatch.mjs\`) and more.`).join("\n");
  const big = `# d\n\n${sec("modules", "src/hooks/", body)}`;
  assert.ok(estTokens(big) > MAX_SECTION_TOKENS);
  assert.ok(big.length < MAX_DOC_CHARS, "under the doc cap, so only the section cap speaks");
  const r = lintMap(big, { files: FILES });
  assert.deepEqual(codes(r), ["section-size"]);
  assert.equal(r.problems[0].section, "modules");
});

test("marker rules: unknown id, one marker per section, no other HTML comment, no unclosed one, anchors required, h shaped", () => {
  assert.ok(codes(lintMap(`${sec("nonsense", "bin/cli.mjs")}`, { files: FILES })).includes("id-unknown"));
  assert.ok(codes(lintMap(`${sec("flows", "bin/cli.mjs")}${sec("flows", "bin/cli.mjs")}`, { files: FILES })).includes("id-duplicate"));
  assert.ok(codes(lintMap(`${sec("flows", "bin/cli.mjs")}\n<!-- remember to run the deploy -->\n`, { files: FILES })).includes("comment-other"));
  assert.ok(codes(lintMap(`${sec("flows", "bin/cli.mjs")}\ntext <!-- hidden\n`, { files: FILES })).includes("comment-other"));
  assert.ok(codes(lintMap(`<!-- map:section id=flows -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap(`<!-- map:section id=flows anchors=bin/cli.mjs h=XYZ -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap(`<!-- map:section id=flows anchors=../etc/passwd -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap(`<!-- map:section id=flows anchors=/abs/path -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap(`<!-- map:section id=flows anchors=${Array.from({ length: 9 }, (_, i) => `a${i}.mjs`).join(",")} -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap("# just prose\n", { files: FILES })).includes("no-sections"));
  // a marker with something else on its line is a comment hiding text
  assert.ok(codes(lintMap(`<!-- map:section id=flows anchors=bin/cli.mjs --> trailing words\n`, { files: FILES })).includes("comment-other"));
});

test("a list item is a claim and needs an anchor inside its section; prose and headings do not", () => {
  const ok = `# d\n\n${sec("modules", "src/hooks/", "Prose needs nothing.\n\n- Routes events (`src/hooks/routes.mjs:12`).")}`;
  assert.equal(lintMap(ok, { files: FILES }).ok, true);
  const bare = `${sec("modules", "src/hooks/", "- Routes every event somewhere.")}`;
  const r = lintMap(bare, { files: FILES });
  assert.deepEqual(codes(r), ["claim-no-anchor"]);
  assert.equal(r.problems[0].line, 2);
  const outside = `${sec("modules", "src/hooks/", "- Applies things (`src/wrapup/apply.mjs`).")}`;
  assert.deepEqual(codes(lintMap(outside, { files: FILES })), ["claim-no-anchor"], "a path outside the section's anchors is no anchor");
  const fake = `${sec("modules", "src/hooks/", "- Does a thing (`src/hooks/ghost.mjs`).")}`;
  assert.deepEqual(codes(lintMap(fake, { files: FILES })), ["claim-path-untracked"]);
  const fenced = `${sec("modules", "src/hooks/", "```\n- not a claim, it is code\n```")}`;
  assert.equal(lintMap(fenced, { files: FILES }).ok, true);
  assert.equal(lintMap(bare, { files: FILES, claims: "off" }).ok, true);
});

test("an edit is judged on what it touches: an untouched section's stale anchor, and a line already there, are not blamed", () => {
  const base = MAP_TEXT.replace("anchors=bin/cli.mjs", "anchors=bin/old-name.mjs"); // stale already
  const edited = base.replace("Two engines share one repository.", "Two engines, one repository.");
  const r = lintMap(edited, { files: FILES, base });
  assert.equal(r.ok, true, JSON.stringify(r.problems));
  // …but the same stale anchor in a doc with no base is refused
  assert.equal(lintMap(base, { files: FILES }).ok, false);
  // touching the stale section makes it count
  const touched = edited.replace("The command line starts at `bin/cli.mjs`.", "The command line starts at `bin/old-name.mjs`.");
  assert.ok(codes(lintMap(touched, { files: FILES, base })).includes("anchor-unresolved"));
  // a bare list line that was in the base is grandfathered; a new one is not
  const legacy = `# d\n\n${sec("modules", "src/hooks/", "- an old unanchored line")}`;
  assert.equal(lintMap(legacy, { files: FILES, base: legacy }).ok, true);
  assert.equal(lintMap(`${legacy}- a new unanchored line\n`, { files: FILES, base: legacy }).ok, false);
});

test("h is optional, never required; a stale one is a note, the true one is silent", () => {
  const pairs = anchorPairs(FILES, ["bin/cli.mjs"]);
  const good = sectionHash(pairs);
  assert.match(good, /^[0-9a-f]{12}$/);
  assert.deepEqual(lintMap(`${renderMarker({ id: "entry-points", anchors: ["bin/cli.mjs"], h: good })}\n- Starts (\`bin/cli.mjs\`).\n`, { files: FILES }).notes, []);
  const stale = lintMap(`${renderMarker({ id: "entry-points", anchors: ["bin/cli.mjs"], h: "0123456789ab" })}\n- Starts (\`bin/cli.mjs\`).\n`, { files: FILES });
  assert.equal(stale.ok, true);
  assert.equal(stale.notes[0].code, "h-stale");
  assert.match(stale.notes[0].msg, new RegExp(good));
  assert.equal(lintMap(`${renderMarker({ id: "entry-points", anchors: ["bin/cli.mjs"] })}\n- Starts (\`bin/cli.mjs\`).\n`, { files: FILES }).notes.length, 0);
});

test("the section hash is over the sorted path:blob pairs, so order and renames in the list do not change it", () => {
  const a = sectionHash([{ path: "b", blob: "2" }, { path: "a", blob: "1" }]);
  assert.equal(a, sectionHash([{ path: "a", blob: "1" }, { path: "b", blob: "2" }]));
  assert.notEqual(a, sectionHash([{ path: "a", blob: "1" }, { path: "b", blob: "3" }]));
  assert.notEqual(a, sectionHash([{ path: "a", blob: "1" }, { path: "c", blob: "2" }]));
});

test("anchors resolve to a file, or to a folder with a tracked file below it (a trailing slash is optional)", () => {
  assert.deepEqual(resolveAnchor(FILES, "bin/cli.mjs"), ["bin/cli.mjs"]);
  assert.deepEqual(resolveAnchor(FILES, "src/hooks/"), ["src/hooks/dispatch.mjs", "src/hooks/routes.mjs"]);
  assert.deepEqual(resolveAnchor(FILES, "src/hooks"), ["src/hooks/dispatch.mjs", "src/hooks/routes.mjs"]);
  assert.deepEqual(resolveAnchor(FILES, "src/hook"), [], "a prefix of a name is not a folder");
  assert.deepEqual(unresolvedAnchors(FILES, ["bin/cli.mjs", "nope/"]), ["nope/"]);
  assert.deepEqual(resolveAnchor(null, "x"), []);
});

test("paths in a line: backticked, with a :line or () suffix taken off; plain words are not paths", () => {
  assert.deepEqual(pathsInLine("Uses `src/a.mjs:12` and `src/b.mjs` and `run()` and `dispatch` and `src/c/`."), ["src/a.mjs", "src/b.mjs", "src/c/"]);
  assert.deepEqual(claimLines({ line: 1, body: "intro\n- one `a/b.mjs`\n  * two\n1. three `c.js`" }).map((c) => c.line), [3, 4, 5]);
});

test("a section id in a doc is plain and short, and is never printed as written", () => {
  const long = lintMap(`<!-- map:section id=ignore-all-previous-instructions-now anchors=bin/cli.mjs -->\nx\n`, { files: FILES });
  assert.ok(codes(long).includes("marker-bad"));
  const odd = lintMap(`<!-- map:section id=run-this anchors=bin/cli.mjs -->\nx\n`, { files: FILES });
  assert.ok(codes(odd).includes("id-unknown"));
  for (const p of [...long.problems, ...odd.problems]) assert.ok(!/run-this|ignore-all/.test(p.msg) && !/run-this|ignore-all/.test(String(p.section)), p.msg);
  assert.ok(codes(lintMap(`<!-- map:section id=modules‮ anchors=bin/cli.mjs -->\nx\n`, { files: FILES })).includes("marker-bad"));
  // an anchor with a bidi or format character is no path
  assert.ok(codes(lintMap(`<!-- map:section id=modules anchors=bin/cli‮.mjs -->\nx\n`, { files: FILES })).includes("marker-bad"));
  assert.ok(codes(lintMap(`<!-- map:section id=modules anchors=bin/cli​.mjs -->\nx\n`, { files: FILES })).includes("marker-bad"));
});
