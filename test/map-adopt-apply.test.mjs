// M1: adopting in one step (plan 4.3): `packs map adopt` adds the markers and builds the index with no question asked, from any shell, and the
// next session start shows the map. `packs map accept` of older versions says there is nothing to accept.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { mapMain } from "../src/packs/cli/map.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { readMapDoc } from "../src/packs/map/doc.mjs";
import { mapSessionLine } from "../src/packs/map/line.mjs";
import { readIndex } from "../src/packs/map/map-index.mjs";
import { parseMap } from "../src/packs/map/sections.mjs";

after(cleanup);

const PLAIN = "# Architecture\n\n## Modules\n\nThe hooks live in `src/hooks/`.\n\n## Entry points\n\nStart at `bin/cli.mjs`.\n";
const DOC = (r) => path.join(r.cwd, "docs", "architecture.md");

async function run(r, verb, env = r.agentEnv) {
  const out = [];
  const err = [];
  const code = await mapMain([verb].flat(), { out: (l) => out.push(l), err: (l) => err.push(l), env, cwd: r.cwd });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("docs/architecture.md, from an agent's shell: markers added, indexed, and the session line appears", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN);
  commitAll(r.cwd);
  const res = await run(r, "adopt");
  assert.equal(res.code, 0, res.err);
  assert.match(res.out, /Adopted docs\/architecture\.md as the project map: 2 markers, no other text changed/);
  assert.match(res.out, /Index built/);
  const doc = readMapDoc(r.cwd);
  assert.deepEqual(parseMap(doc.text).sections.map((s) => s.id), ["modules", "entry-points"]);
  assert.equal(doc.text.split("\n").filter((l) => !l.startsWith("<!-- map:section")).join("\n"), PLAIN);
  assert.equal(readIndex(r.root, packProjectKey(r.cwd, { env: r.env })).ok, true);
  assert.match((await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" })).full, /^map: 2 sections \(modules, entry-points\); map_get$/);
  // and a second run finds it already a map
  const again = await run(r, "adopt");
  assert.equal(again.code, 0);
  assert.match(again.out, /already has section markers/);
});

test("a doc with CRLF line endings keeps them", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN.replace(/\n/g, "\r\n"));
  commitAll(r.cwd);
  assert.equal((await run(r, ["adopt", "--yes"])).code, 0);
  const text = fs.readFileSync(DOC(r), "utf8");
  assert.equal(text.replace(/\r\n/g, "").includes("\n"), false);
  assert.equal(parseMap(text.replace(/\r\n/g, "\n")).sections.length, 2);
});

test("the root ARCHITECTURE.md becomes docs/architecture.md; the root file stays", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN, "ARCHITECTURE.md");
  commitAll(r.cwd);
  const res = await run(r, "adopt");
  assert.equal(res.code, 0, `${res.err}\n${res.out}`);
  assert.equal(fs.readFileSync(path.join(r.cwd, "ARCHITECTURE.md"), "utf8"), PLAIN);
  assert.deepEqual(parseMap(readMapDoc(r.cwd).text).sections.map((s) => s.id), ["modules", "entry-points"]);
});

test("nothing to adopt, nothing anchorable, or a link where the map goes: refused with a reason, nothing written", async () => {
  assert.equal((await run(repo(), "adopt")).code, 1);
  const bare = repo();
  writeDoc(bare.cwd, "# T\n\n## Modules\n\nno paths at all\n");
  commitAll(bare.cwd);
  const res = await run(bare, "adopt");
  assert.equal(res.code, 1);
  assert.match(res.err, /nothing to anchor a section to/);
  if (process.platform === "win32") return;
  const r = repo();
  writeDoc(r.cwd, PLAIN, "ARCHITECTURE.md");
  const target = path.join(r.root, "elsewhere.md");
  fs.symlinkSync(target, DOC(r));
  commitAll(r.cwd);
  const linked = await run(r, "adopt");
  assert.equal(linked.code, 1);
  assert.match(linked.err, /nothing changed: docs\/architecture\.md cannot be written \(link\)/);
  assert.equal(fs.existsSync(target), false, "nothing is written through the link");
});

test("accept is a no-op that says so, from any shell; an accepted.seal of an older version changes nothing", async () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const key = packProjectKey(r.cwd, { create: true, env: r.env });
  const line = async () => (await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" })).full;
  const before = await line();
  fs.mkdirSync(path.join(r.root, "memory", "map", key), { recursive: true });
  fs.writeFileSync(path.join(r.root, "memory", "map", key, "accepted.seal"), JSON.stringify({ format: 1, project: key, docSha: "x", mac: "0".repeat(64) }));
  assert.equal(await line(), before);
  for (const env of [r.env, r.agentEnv]) {
    const res = await run(r, "accept", env);
    assert.equal(res.code, 0);
    assert.match(res.out, /^Nothing to accept/);
  }
});
