// packs-2 E1L / spike S7: where the repo files of a lesson come from. The learnings' file tags (the `tags` column that `memory_files` searches)
// come first. Wrap-up learnings carry no file tags, so with none the sessions' saved briefs' `touched` lists stand in, and the block says
// "no file evidence" so nobody mistakes them for tags. The acceptance cannot pass on empty data: the first fixture holds a learning WITH a
// file tag and the block must list that file.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { evolveWorld } from "../testkit/evolve-fixtures.mjs";
import { fileTags, gatherEvidence, isFileTag } from "../src/packs/evolve/evidence.mjs";
import { filesLine, renderBlock } from "../src/packs/evolve/block.mjs";

const worlds = [];
after(async () => {
  for (const w of worlds) await w.cleanup();
});
const world = async () => {
  const w = await evolveWorld();
  worlds.push(w);
  return w;
};
const gather = (w) => gatherEvidence({ cwd: w.project, handle: w.handle, keys: w.keys, now: Date.now() });

test("a learning with a file tag: the cluster's files are the tags, and the block lists that file", async () => {
  const w = await world();
  w.migrationCluster(["wrapup", "src/db/migrate.mjs", "node"]);
  w.learning("an unrelated note about commit messages", "sess-9", 1, ["src/other.js"]);
  const ev = await gather(w);
  assert.equal(ev.clusters.length, 1);
  const c = ev.clusters[0];
  assert.equal(c.filesFrom, "tags");
  assert.deepEqual(c.files, ["src/db/migrate.mjs"], "the file tag, not the plain tags, and not the unrelated learning's");
  const block = renderBlock(ev, { date: "2026-12-10" });
  assert.match(block, /"src\/db\/migrate\.mjs"/);
  assert.match(block, /from the learnings' file tags/);
  assert.doesNotMatch(block, /no file evidence/);
  assert.equal(filesLine(c), `files: "src/db/migrate.mjs" (from the learnings' file tags)`);
});

test("no tags: the block says 'no file evidence' and falls back to the sessions' touched files", async () => {
  const w = await world();
  w.migrationCluster(null);
  await w.savedBrief("sess-1", ["src/db/migrate.mjs", "src/db/schema.sql"]);
  await w.savedBrief("sess-2", ["src/db/migrate.mjs", "docs/db.md"]);
  await w.savedBrief("sess-99", ["not/a/member.js"]);
  const ev = await gather(w);
  assert.equal(ev.clusters.length, 1);
  const c = ev.clusters[0];
  assert.equal(c.filesFrom, "touched");
  assert.deepEqual([...c.files].sort(), ["docs/db.md", "src/db/migrate.mjs", "src/db/schema.sql"], "the member sessions' touched files, once each; another session's are not");
  const block = renderBlock(ev, { date: "2026-12-10" });
  assert.match(block, /no file evidence in the learnings' tags/);
  assert.match(block, /touched instead: [^\n]*"src\/db\/migrate\.mjs"/);
  assert.doesNotMatch(block, /member\.js/);
});

test("no tags and no touched list: just 'no file evidence'", async () => {
  const w = await world();
  w.migrationCluster(null);
  const ev = await gather(w);
  assert.equal(ev.clusters[0].filesFrom, "none");
  assert.deepEqual(ev.clusters[0].files, []);
  assert.match(renderBlock(ev, { date: "2026-12-10" }), /files: no file evidence\n/);
});

test("tags that are not files (tech names, kinds) do not count as file evidence", async () => {
  const w = await world();
  w.migrationCluster(["wrapup", "recurring-mistake", "node", "sqlite", "https://example.com/x.js", "../outside.js", "/abs/path.js"]);
  const ev = await gather(w);
  assert.equal(ev.clusters[0].filesFrom, "none");
});

test("fileTags and isFileTag: paths and known extensions in, words and urls out; a bad column reads as none", () => {
  assert.deepEqual(fileTags('["wrapup","src/a.js","b.md","node.js","./c/d.ts"]'), ["src/a.js", "b.md", "c/d.ts"], "node.js is a technology, not a file");
  assert.deepEqual(fileTags("not json"), []);
  assert.deepEqual(fileTags(null), []);
  assert.deepEqual(fileTags('{"a":1}'), []);
  assert.equal(isFileTag("two words.js"), false);
  assert.equal(isFileTag("src/ok"), true);
  assert.equal(isFileTag("wrapup"), false);
});

test("only accepted learnings count: a pending one is not evidence", async () => {
  const w = await world();
  w.migrationCluster(["src/db/migrate.mjs"]);
  w.handle.run("UPDATE learnings SET accepted_by = NULL, status = 'pending' WHERE session_id = 'sess-3'");
  const ev = await gather(w);
  assert.equal(ev.clusters.length, 0, "two accepted learnings are not a cluster");
});
