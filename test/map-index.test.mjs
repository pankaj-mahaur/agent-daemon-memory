// M1: the map's index (src/packs/map/map-index.mjs; plan 4.3): derived from the doc and the tracked files, sealed by the agent signer, rebuildable.
// A lost, forged or altered index reads as absent and costs a rebuild.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, git, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { INDEX_PAIRS_MAX, buildIndex, readIndex, rebuildIndex } from "../src/packs/map/map-index.mjs";
import { docSha, sectionHash } from "../src/packs/map/sections.mjs";
import { anchorPairs, trackedFiles } from "../src/packs/map/tree.mjs";
import { recordPath } from "../src/packs/store.mjs";

after(cleanup);

test("buildIndex: one row per section with its one-line summary, the anchors' blob ids and the true hash", () => {
  const { cwd } = repo();
  const files = trackedFiles(cwd, { remainingMs: 5000 });
  const idx = buildIndex({ text: MAP_TEXT, files, head: "a".repeat(40), now: new Date("2026-12-10T10:00:00Z") });
  assert.equal(idx.docSha, docSha(MAP_TEXT));
  assert.equal(idx.head, "a".repeat(40));
  assert.deepEqual(idx.sections.map((s) => s.id), ["modules", "entry-points"]);
  const modules = idx.sections[0];
  assert.equal(modules.oneLine, "Two engines share one repository.");
  assert.deepEqual(modules.anchors.map((a) => a.path), ["src/hooks/dispatch.mjs", "src/hooks/routes.mjs", "src/wrapup/apply.mjs"]);
  assert.equal(modules.anchors[0].blob, files.get("src/hooks/dispatch.mjs"));
  assert.equal(modules.anchorFiles, 3);
  assert.equal(modules.h, sectionHash(anchorPairs(files, ["src/hooks/", "src/wrapup/"])));
});

test("rebuildIndex writes a sealed record in the map store; readIndex gives it back; a rebuild after the tree moved changes h", () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  assert.ok(project);
  const built = rebuildIndex({ cwd: r.cwd, root: r.root, project });
  assert.equal(built.ok, true, JSON.stringify(built));
  const back = readIndex(r.root, project);
  assert.equal(back.ok, true);
  assert.equal(back.record.format, 1);
  assert.equal(back.record.docSha, docSha(MAP_TEXT));
  assert.equal(back.record.head, git(r.cwd, ["rev-parse", "HEAD"]).trim());
  assert.ok(typeof back.record.mac === "string" && back.record.mac.length === 64);
  assert.ok(fs.existsSync(path.join(r.root, "memory", "map", project, "index.json")));
  const h1 = back.record.sections[0].h;
  fs.appendFileSync(path.join(r.cwd, "src/hooks/dispatch.mjs"), "// changed\n");
  commitAll(r.cwd);
  assert.equal(rebuildIndex({ cwd: r.cwd, root: r.root, project }).ok, true);
  assert.notEqual(readIndex(r.root, project).record.sections[0].h, h1);
  assert.equal(readIndex(r.root, project).record.sections[1].h, back.record.sections[1].h, "the section whose anchors did not change keeps its hash");
});

test("a forged, altered or unsealed index reads as absent (and a rebuild repairs it)", () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  rebuildIndex({ cwd: r.cwd, root: r.root, project });
  const file = recordPath(r.root, "map", project, "index");
  const good = fs.readFileSync(file, "utf8");
  // altered: one character of a hash
  fs.writeFileSync(file, good.replace(/"h":"([0-9a-f])/, (m, c) => `"h":"${c === "0" ? "1" : "0"}`));
  assert.deepEqual(readIndex(r.root, project), { ok: false, reason: "bad-seal" });
  // forged: no mac
  const forged = JSON.parse(good);
  delete forged.mac;
  fs.writeFileSync(file, JSON.stringify(forged));
  assert.equal(readIndex(r.root, project).ok, false);
  // copied from another project
  const other = JSON.parse(good);
  fs.mkdirSync(path.join(r.root, "memory", "map", "prj_OTHER1"), { recursive: true });
  fs.writeFileSync(path.join(r.root, "memory", "map", "prj_OTHER1", "index.json"), JSON.stringify(other));
  assert.equal(readIndex(r.root, "prj_OTHER1").ok, false);
  assert.equal(rebuildIndex({ cwd: r.cwd, root: r.root, project }).ok, true);
  assert.equal(readIndex(r.root, project).ok, true);
});

test("rebuild says why it cannot: no doc, no git, no project key", () => {
  const r = repo();
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  assert.match(rebuildIndex({ cwd: r.cwd, root: r.root, project }).why, /no readable docs\/architecture\.md/);
  writeDoc(r.cwd, MAP_TEXT);
  assert.match(rebuildIndex({ cwd: r.cwd, root: r.root, project: null }).why, /no project key/);
  fs.rmSync(path.join(r.cwd, ".git"), { recursive: true, force: true });
  assert.match(rebuildIndex({ cwd: r.cwd, root: r.root, project }).why, /git did not answer/);
});

test("a section over a big folder keeps at most INDEX_PAIRS_MAX pairs and the true count; h still covers every file", () => {
  const extra = Object.fromEntries(Array.from({ length: INDEX_PAIRS_MAX + 50 }, (_, i) => [`big/f${String(i).padStart(4, "0")}.txt`, `${i}\n`]));
  const r = repo(extra);
  const files = trackedFiles(r.cwd, { remainingMs: 8000 });
  const text = "<!-- map:section id=modules anchors=big/ -->\ntext\n";
  const a = buildIndex({ text, files });
  assert.equal(a.sections[0].anchors.length, INDEX_PAIRS_MAX);
  assert.equal(a.sections[0].anchorFiles, INDEX_PAIRS_MAX + 50);
  const changed = new Map(files);
  changed.set(`big/f${String(INDEX_PAIRS_MAX + 49).padStart(4, "0")}.txt`, "f".repeat(40));
  assert.notEqual(buildIndex({ text, files: changed }).sections[0].h, a.sections[0].h);
});
