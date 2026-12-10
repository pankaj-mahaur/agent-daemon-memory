// M1: adopting in one step (plan 4.3): `packs map adopt` shows the markers, asks, applies them through wrap-up's own apply with the user's review
// token and accepts the result, so the next session start shows the map. A seam test (the user's terminal stood in).

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, ownTerminal, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { mapMain } from "../src/packs/cli/map.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { readMapDoc } from "../src/packs/map/doc.mjs";
import { mapTrust } from "../src/packs/map/trust.mjs";
import { mapSessionLine } from "../src/packs/map/line.mjs";
import { readIndex } from "../src/packs/map/map-index.mjs";
import { parseMap } from "../src/packs/map/sections.mjs";
import { listProposals } from "../src/wrapup/store.mjs";

after(cleanup);

const PLAIN = "# Architecture\n\n## Modules\n\nThe hooks live in `src/hooks/`.\n\n## Entry points\n\nStart at `bin/cli.mjs`.\n";

async function adopt(r, answers = ["y"]) {
  const t = ownTerminal(answers);
  const out = [];
  const err = [];
  const code = await mapMain(["adopt"], { out: (l) => out.push(l), err: (l) => err.push(l), env: r.env, cwd: r.cwd, gate: t.gate });
  return { code, out: out.join("\n"), err: err.join("\n"), asked: t.asked };
}
const project = (r) => packProjectKey(r.cwd, { create: true, env: r.env });

test("docs/architecture.md: one command, one yes: markers added, applied, accepted, indexed, and the session line appears", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN);
  commitAll(r.cwd);
  const res = await adopt(r);
  assert.equal(res.code, 0, res.err);
  assert.equal(res.asked.length, 1, "one question, one step");
  assert.match(res.out, /Accepted docs\/architecture\.md \(/);
  const doc = readMapDoc(r.cwd);
  assert.deepEqual(parseMap(doc.text).sections.map((s) => s.id), ["modules", "entry-points"]);
  assert.equal(doc.text.split("\n").filter((l) => !l.startsWith("<!-- map:section")).join("\n"), PLAIN);
  const p = project(r);
  assert.equal(mapTrust({ root: r.root, project: p, doc }).state, "accepted");
  assert.equal(readIndex(r.root, p).ok, true);
  assert.match((await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" })).full, /^map: 2 sections \(modules, entry-points\)/);
  // it is an applied wrap-up proposal, so the user's own undo works
  const applied = listProposals(r.cwd, { status: "applied" });
  assert.equal(applied.length, 1);
  assert.equal(applied[0].kind, "doc-update");
  assert.equal(applied[0].host, "map-adopt");
  // and a second run finds it already a map
  const again = await adopt(r);
  assert.equal(again.code, 0);
  assert.match(again.out, /already has section markers/);
});

test("a no changes nothing: no markers, no proposal, no seal", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN);
  commitAll(r.cwd);
  const res = await adopt(r, ["n"]);
  assert.equal(res.code, 1);
  assert.match(res.out, /Not adopted\. Nothing changed\./);
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), PLAIN);
  assert.equal(listProposals(r.cwd).length, 0);
  assert.equal(mapTrust({ root: r.root, project: project(r), doc: readMapDoc(r.cwd) }).state, "never");
});

test("the root ARCHITECTURE.md becomes docs/architecture.md (a new doc) and is accepted; the root file stays", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN, "ARCHITECTURE.md");
  commitAll(r.cwd);
  const res = await adopt(r);
  assert.equal(res.code, 0, `${res.err}\n${res.out}`);
  assert.equal(fs.readFileSync(path.join(r.cwd, "ARCHITECTURE.md"), "utf8"), PLAIN);
  const doc = readMapDoc(r.cwd);
  assert.equal(doc.ok, true);
  assert.deepEqual(parseMap(doc.text).sections.map((s) => s.id), ["modules", "entry-points"]);
  assert.equal(mapTrust({ root: r.root, project: project(r), doc }).state, "accepted");
  assert.equal(listProposals(r.cwd, { status: "applied" })[0].kind, "doc-new");
});

test("nothing to adopt, nothing anchorable, or the doc edited between the preview and the yes: refused with a reason, nothing written", async () => {
  const none = repo();
  assert.equal((await adopt(none)).code, 1);
  const bare = repo();
  writeDoc(bare.cwd, "# T\n\n## Modules\n\nno paths at all\n");
  commitAll(bare.cwd);
  const res = await adopt(bare);
  assert.equal(res.code, 1);
  assert.match(res.err, /nothing to anchor a section to/);
  assert.equal(listProposals(bare.cwd).length, 0);
  // the user's terminal answers yes, but the doc changed under it: what they saw is not what is there, so nothing is applied and nothing sealed
  const r = repo();
  writeDoc(r.cwd, PLAIN);
  commitAll(r.cwd);
  const t = ownTerminal([]);
  t.gate.ask = async () => {
    writeDoc(r.cwd, `${PLAIN}\nA late line.\n`);
    return "y";
  };
  const out = [];
  const err = [];
  const code = await mapMain(["adopt"], { out: (l) => out.push(l), err: (l) => err.push(l), env: r.env, cwd: r.cwd, gate: t.gate });
  assert.equal(code, 1, `${out.join("\n")}\n${err.join("\n")}`);
  assert.match(err.join("\n"), /changed while you were deciding/);
  assert.equal(listProposals(r.cwd).length, 0);
  assert.equal(mapTrust({ root: r.root, project: project(r), doc: readMapDoc(r.cwd) }).state, "never");
});

test("adopt shows the whole text it would accept (nothing of it is hidden by showing only the markers), then seals exactly that", async () => {
  const r = repo();
  const doc = `${PLAIN}\nAn untouched paragraph the user must see before accepting.\n`;
  writeDoc(r.cwd, doc);
  commitAll(r.cwd);
  const res = await adopt(r);
  assert.equal(res.code, 0, res.err);
  assert.match(res.out, /whole text you would be accepting/);
  assert.match(res.out, /^\+An untouched paragraph the user must see before accepting\.$/m);
  assert.match(res.out, /Accepted docs\/architecture\.md \(/);
  assert.equal(mapTrust({ root: r.root, project: project(r), doc: readMapDoc(r.cwd) }).state, "accepted");
});
