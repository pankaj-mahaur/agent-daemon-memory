// M1: who may see the map at session start (src/packs/map/{trust,line}.mjs; plan 4.3, 5.5): only a version the user accepted. A hand edit or a pull
// changes the sha and injection stops; a record that is altered, from another project or place, or sealed for another purpose is no acceptance.
// The user's accept is stood in here by sealing with the user's key directly (the token-gated path is map-accept-seal, a seam test).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { acceptNow, cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { readMapDoc } from "../src/packs/map/doc.mjs";
import { mapTrust, readAccepted } from "../src/packs/map/trust.mjs";
import { mapSessionLine } from "../src/packs/map/line.mjs";
import { mapStatus, mapStatusLines } from "../src/packs/map/status.mjs";
import { SEAL_PURPOSE, sealRecord } from "../src/security/user-seal.mjs";
import { docSha } from "../src/packs/map/sections.mjs";

after(cleanup);

const ready = () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  r.project = packProjectKey(r.cwd, { create: true, env: r.env });
  r.trust = () => mapTrust({ root: r.root, project: r.project, doc: readMapDoc(r.cwd) });
  r.line = () => mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code", now: Date.parse("2026-12-10T13:00:00Z") });
  return r;
};

test("the states: never accepted, accepted, changed by a hand edit, absent; a checkout's line endings are not an edit", async () => {
  const r = ready();
  assert.equal(r.trust().state, "never");
  assert.equal(await r.line(), null, "an unaccepted map is not injected");
  acceptNow(r);
  const t = r.trust();
  assert.equal(t.state, "accepted");
  assert.equal(t.acceptedAt, "2026-12-10T10:00:00.000Z");
  assert.deepEqual(await r.line(), { full: "map: 2 sections (modules, entry-points), accepted 3h ago; map_get", short: "map: 2 sections; map_get" });
  writeDoc(r.cwd, MAP_TEXT.replace(/\n/g, "\r\n"));
  assert.equal(r.trust().state, "accepted");
  writeDoc(r.cwd, `${MAP_TEXT}- A later line (\`bin/cli.mjs\`).\n`);
  assert.equal(r.trust().state, "changed");
  assert.equal(await r.line(), null, "after a hand edit injection stops");
  fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
  assert.equal(r.trust().state, "absent");
});

test("a record that is altered, copied from another project or place, or sealed for another purpose, is not an acceptance", () => {
  const r = ready();
  acceptNow(r);
  const file = path.join(r.root, "memory", "map", r.project, "accepted.seal");
  const good = fs.readFileSync(file, "utf8");
  const rec = JSON.parse(good);
  // the sha is edited to match a doc the user never saw
  writeDoc(r.cwd, `${MAP_TEXT}- Hidden (\`bin/cli.mjs\`).\n`);
  fs.writeFileSync(file, JSON.stringify({ ...rec, docSha: readMapDoc(r.cwd).sha }));
  assert.equal(r.trust().state, "unverified");
  const { mac, ...bare } = rec;
  assert.ok(mac);
  fs.writeFileSync(file, JSON.stringify({ ...bare, docSha: readMapDoc(r.cwd).sha }));
  assert.equal(r.trust().state, "unverified", "no mac");
  // another project's record put here
  fs.writeFileSync(file, good);
  writeDoc(r.cwd, MAP_TEXT);
  assert.equal(r.trust().state, "accepted");
  assert.equal(mapTrust({ root: r.root, project: "prj_OTHER", doc: readMapDoc(r.cwd) }).state, "never");
  fs.mkdirSync(path.join(r.root, "memory", "map", "prj_OTHER"), { recursive: true });
  fs.writeFileSync(path.join(r.root, "memory", "map", "prj_OTHER", "accepted.seal"), good);
  assert.equal(mapTrust({ root: r.root, project: "prj_OTHER", doc: readMapDoc(r.cwd) }).state, "unverified", "bound to its project");
  // sealed with the user's key for another purpose
  const wrongPurpose = sealRecord({ format: 1, project: r.project, rel: "docs/architecture.md", docSha: docSha(MAP_TEXT), text: MAP_TEXT, at: "2026-12-10T00:00:00.000Z" }, SEAL_PURPOSE.protectOff, { root: r.root });
  fs.writeFileSync(file, JSON.stringify(wrongPurpose));
  assert.equal(r.trust().state, "unverified");
  // sealed for another file
  const otherFile = sealRecord({ format: 1, project: r.project, rel: "ARCHITECTURE.md", docSha: docSha(MAP_TEXT), text: MAP_TEXT, at: "2026-12-10T00:00:00.000Z" }, SEAL_PURPOSE.mapAccepted, { root: r.root });
  fs.writeFileSync(file, JSON.stringify(otherFile));
  assert.equal(r.trust().state, "unverified");
  // a link is never followed
  if (process.platform !== "win32") {
    fs.rmSync(file);
    fs.writeFileSync(path.join(r.root, "elsewhere"), good);
    fs.symlinkSync(path.join(r.root, "elsewhere"), file);
    assert.equal(readAccepted(r.root, r.project, "docs/architecture.md").ok, false);
  }
  // oversize
  fs.rmSync(file);
  fs.writeFileSync(file, "x".repeat(70 * 1024));
  assert.equal(readAccepted(r.root, r.project, "docs/architecture.md").ok, false);
});

test("a key that is not this install's: every acceptance reads as unverified (so no injection)", async () => {
  const r = ready();
  acceptNow(r);
  assert.equal(r.trust().state, "accepted");
  fs.writeFileSync(path.join(r.root, "memory", "wrapup.key"), "a".repeat(64));
  assert.equal(r.trust().state, "unverified");
  assert.equal(await r.line(), null);
});

test("the map doc is read safely: a link, a folder, a huge file, a path through a link are refused and never followed", { skip: process.platform === "win32" }, () => {
  const r = repo();
  const secret = path.join(path.dirname(r.cwd), "secret.md");
  fs.writeFileSync(secret, "TOP SECRET\n");
  fs.symlinkSync(secret, path.join(r.cwd, "docs", "architecture.md"));
  assert.deepEqual(readMapDoc(r.cwd), { ok: false, reason: "link" });
  fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
  fs.mkdirSync(path.join(r.cwd, "docs", "architecture.md"));
  assert.deepEqual(readMapDoc(r.cwd), { ok: false, reason: "not-a-file" });
  fs.rmdirSync(path.join(r.cwd, "docs", "architecture.md"));
  fs.writeFileSync(path.join(r.cwd, "docs", "architecture.md"), "x".repeat(70 * 1024));
  assert.deepEqual(readMapDoc(r.cwd), { ok: false, reason: "oversize" });
  fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
  fs.rmSync(path.join(r.cwd, "docs"), { recursive: true });
  const outside = path.join(path.dirname(r.cwd), "outside-docs");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "architecture.md"), "OUTSIDE\n");
  fs.symlinkSync(outside, path.join(r.cwd, "docs"));
  assert.deepEqual(readMapDoc(r.cwd), { ok: false, reason: "link" });
  assert.deepEqual(readMapDoc(path.join(r.cwd, "nope")), { ok: false, reason: "absent" });
});

test("status and doctor say what to do, in the plugin's own words", () => {
  const r = ready();
  let s = mapStatus({ cwd: r.cwd, env: r.env, root: r.root });
  assert.equal(s.state, "never");
  assert.match(mapStatusLines(s)[0], /you have not accepted this map yet.*packs map accept/);
  acceptNow(r);
  s = mapStatus({ cwd: r.cwd, env: r.env, root: r.root });
  assert.deepEqual([s.state, s.index, s.sections], ["accepted", "missing", ["modules", "entry-points"]]);
  writeDoc(r.cwd, "# prose only\n");
  s = mapStatus({ cwd: r.cwd, env: r.env, root: r.root });
  assert.equal(s.state, "not-a-map");
  assert.match(mapStatusLines(s)[0], /not a project map.*packs map adopt/);
  fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
  s = mapStatus({ cwd: r.cwd, env: r.env, root: r.root });
  assert.equal(s.state, "absent");
  assert.match(mapStatusLines(s)[0], /no project map yet/);
});

test("status prints a section id from the doc only when it is one of the five", () => {
  const r = ready();
  writeDoc(r.cwd, `${MAP_TEXT}<!-- map:section id=run-this anchors=bin/cli.mjs -->\nx\n`);
  const s = mapStatus({ cwd: r.cwd, env: r.env, root: r.root });
  assert.deepEqual(s.sections, ["modules", "entry-points", "?"]);
  assert.ok(!mapStatusLines(s).join("\n").includes("run-this"));
});
