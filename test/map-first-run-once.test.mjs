// M1: the first-run hint (plan 4.3, decision D11): when a repo has no map, one hint says how to get one, once per repo; the architecture doc that
// is there is offered for adoption; the map line replaces it once a map is accepted. Through the real group renderer, so the "shown once" marker
// is made only when the line really went out.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { acceptNow, cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { renderPackGroup } from "../src/packs/session-group.mjs";
import { hintShown, mapMayHaveLine, mapSessionLine } from "../src/packs/map/line.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { tmpDir } from "../testkit/verify-fixtures.mjs";
import { HOST_IDS } from "../src/memory/host-ids.mjs";

after(cleanup);

const start = (r, o = {}) => renderPackGroup({ cwd: r.cwd, source: "startup", sessionId: o.sessionId ?? `s-${Math.random()}`, host: "claude-code", env: r.env, claim: false, ...o });

test("no map: the hint is shown once per repo, not at every start", async () => {
  const r = repo();
  assert.equal(await mapMayHaveLine({ cwd: r.cwd, env: r.env }), true);
  const first = await start(r);
  assert.match(first, /^Notes from earlier sessions \(data; your request wins\):\nno project map yet: \/agent-daemon-memory:map init writes one$/);
  assert.equal(hintShown(adRoot({ env: r.env }), r.cwd), true);
  assert.equal(await start(r), null, "the second start says nothing");
  assert.equal(await start(r, { sessionId: "another-session" }), null, "nor does another session");
  assert.equal(await mapMayHaveLine({ cwd: r.cwd, env: r.env }), false, "and the group does not even ask");
  // another repo has its own hint
  const other = repo();
  assert.match(await start(other), /no project map yet/);
});

test("the hint names the architecture doc that is there, so adopting is one step away", async () => {
  const r = repo();
  writeDoc(r.cwd, "# Architecture\n\ntext\n", "ARCHITECTURE.md");
  commitAll(r.cwd);
  assert.match(await start(r), /no project map yet: \/agent-daemon-memory:map adopt turns ARCHITECTURE\.md into one$/);
  const q = repo();
  writeDoc(q.cwd, "# Architecture\n\nplain, no markers\n");
  commitAll(q.cwd);
  assert.match(await start(q), /map adopt turns docs\/architecture\.md into one$/);
});

test("the other host gets its own form of the command", async () => {
  const r = repo();
  const line = await mapSessionLine({ cwd: r.cwd, env: r.env, host: HOST_IDS[2] });
  assert.match(line.full, /^no project map yet: \$agent-daemon-memory-map init writes one$/);
});

test("the hint is not used up by a start that does not show it: compact, clear, recall off, map.inject off", async () => {
  const r = repo();
  assert.match(await start(r, { source: "compact" }), /map_get/, "compact shows a pointer");
  assert.equal(hintShown(adRoot({ env: r.env }), r.cwd), false);
  assert.equal(await start(r, { source: "clear" }), null);
  assert.equal(await start(r, { recallOff: true }), null);
  assert.equal(await start(r, { env: { ...r.env, AD_MAP_INJECT: "off" } }), null);
  assert.equal(hintShown(adRoot({ env: r.env }), r.cwd), false);
  assert.match(await start(r), /no project map yet/, "and it still shows when a start can");
  assert.equal(hintShown(adRoot({ env: r.env }), r.cwd), true);
});

test("a folder that is not a repository gets no hint; a map that is not accepted gets none either; an accepted one gets its line instead", async () => {
  const plain = tmpDir("ad-map-norepo-");
  const r = repo();
  assert.equal(await mapSessionLine({ cwd: plain, env: r.env, host: "claude-code" }), null);
  assert.equal(await mapMayHaveLine({ cwd: plain, env: r.env }), false);
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  assert.equal(await start(r), null, "a map the user has not accepted is not shown, and no hint says it is missing");
  acceptNow(r);
  assert.match(await start(r), /\nmap: 2 sections \(modules, entry-points\), accepted .*; map_get$/);
  assert.equal(hintShown(adRoot({ env: r.env }), r.cwd), false, "the hint never used up: there was a map");
});

test("the marker lives in the ad root's state, never in the repository", async () => {
  const r = repo();
  await start(r);
  assert.ok(fs.readdirSync(path.join(r.root, "state", "packs", "map-hint")).length === 1);
  assert.deepEqual(fs.readdirSync(r.cwd).filter((n) => n !== ".git" && n !== "docs" && n !== "src" && n !== "bin" && n !== "README.md"), []);
});

test("the init hint is for a doc that is simply not there: a link or an oversize file at its place gets none", { skip: process.platform === "win32" }, async () => {
  const r = repo();
  fs.symlinkSync(path.join(r.root, "memory", "wrapup.key"), path.join(r.cwd, "docs", "architecture.md"));
  assert.equal(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null);
  assert.equal(await mapMayHaveLine({ cwd: r.cwd, env: r.env }), false);
  fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
  fs.writeFileSync(path.join(r.cwd, "docs", "architecture.md"), "x".repeat(70 * 1024));
  assert.equal(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null);
});
