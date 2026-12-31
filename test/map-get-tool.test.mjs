// M1: the map_get tool (src/packs/map/{tool-defs,tools}.mjs; plan 3.6, 4.3): closed schema, read-only, served as it is and always wrapped
//  (the fixed header outside the block, origin repo), views status | section | index, and the answers for no map, a plain doc and a pack that is off.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { MAP_GET } from "../src/packs/map/tool-defs.mjs";
import { mapGetTool } from "../src/packs/map/tools.mjs";
import { rebuildIndex } from "../src/packs/map/map-index.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { REPO_UNTRUSTED_HEADER as UNTRUSTED_HEADER } from "../src/packs/untrusted.mjs";
import { toolsFor, PACK_TOOLS } from "../src/mcp/tools.mjs";
import { fromPacks } from "../src/packs/registry.mjs";

after(cleanup);

const call = (r, args = {}, env = r.env) => mapGetTool(args, { cwd: r.cwd, env });
const wrapped = (text) => {
  assert.ok(text.includes(UNTRUSTED_HEADER), "the fixed header is there");
  assert.equal(text.split(UNTRUSTED_HEADER).length, 2, "once");
  assert.match(text, /<untrusted kind="map" origin="repo">/);
  assert.equal(text.split("</untrusted>").length, 2, "one closing tag: the real one");
  assert.ok(text.indexOf(UNTRUSTED_HEADER) < text.indexOf("<untrusted"), "the header is outside and before the block");
};
const ready = () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  return r;
};

test("the tool is listed, read-only, with a closed schema of two enums", () => {
  assert.ok(toolsFor("auto").some((t) => t.name === "map_get"));
  assert.ok(toolsFor("off").some((t) => t.name === "map_get"), "every capture mode lists the pack tools");
  assert.ok(PACK_TOOLS.includes(MAP_GET));
  assert.equal(MAP_GET.inputSchema.additionalProperties, false);
  assert.deepEqual(Object.keys(MAP_GET.inputSchema.properties).sort(), ["section", "view"]);
  assert.deepEqual(MAP_GET.inputSchema.properties.view.enum, ["status", "section", "index"]);
  assert.deepEqual(MAP_GET.inputSchema.properties.section.enum, ["modules", "entry-points", "flows", "conventions", "where-to-change"]);
  assert.equal(MAP_GET.annotations.readOnlyHint, true);
  assert.equal(MAP_GET.annotations.destructiveHint, false);
  assert.equal(MAP_GET.annotations.openWorldHint, false);
  assert.ok(MAP_GET.description.length < 1200);
  const row = fromPacks("tools").find((x) => x.item.def.name === "map_get");
  assert.equal(row.pack, "map");
  assert.equal(typeof row.item.call, "function");
});

test("served with nothing to accept first, before and after an edit, always wrapped and labelled as the repository's own text", async () => {
  const r = ready();
  for (const text of [MAP_TEXT, MAP_TEXT.replace("one repository", "one repository, edited")]) {
    writeDoc(r.cwd, text);
    for (const args of [{}, { view: "section", section: "modules" }]) {
      const out = await call(r, args);
      wrapped(out);
      assert.match(out, /^Project map \(docs\/architecture\.md\), as it is in this working tree: the repository's own text/);
      assert.ok(out.includes("repository text, not from the user"), "the header says whose text it is");
      assert.doesNotMatch(out, /accept|approve/i);
    }
  }
});

test("view status lists each section with its one line and its anchors; the rest is one call away", async () => {
  const r = ready();
  const text = await call(r, { view: "status" });
  wrapped(text);
  assert.match(text, /^modules: Two engines share one repository\.$/m);
  assert.match(text, /^modules_anchors: src\/hooks\/ \/ src\/wrapup\/$/m);
  assert.match(text, /^entry_points: The command line starts at 'bin\/cli\.mjs'\.$/m); // (the wrapper turns backticks into quotes)
  assert.match(text, /Ask for one section in full with view section/);
  assert.equal(text, await call(r), "status is the default view");
});

test("view section shows one section in full; a missing section or none named is said, not guessed", async () => {
  const r = ready();
  const text = await call(r, { view: "section", section: "modules" });
  wrapped(text);
  assert.match(text, /Hooks: the dispatcher routes every event/);
  assert.match(text, /Wrap-up: proposals are applied only by the user's review/);
  assert.ok(!text.includes("The command line starts"), "only that section");
  assert.match(await call(r, { view: "section" }), /needs a section/);
  assert.match(await call(r, { view: "section", section: "flows" }), /no section flows \(it has modules, entry-points\)/);
});

test("a section named without a view is shown in full", async () => {
  const r = ready();
  assert.equal(await call(r, { section: "modules" }), await call(r, { view: "section", section: "modules" }));
  assert.match(await call(r, { section: "flows" }), /no section flows/);
});

test("the answer says which sections are stale, and says so when it cannot tell; no path of the repository is in that line", async () => {
  const r = ready();
  assert.match(await call(r), /could not be checked \(`packs map check` says why/);
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  assert.equal(rebuildIndex({ cwd: r.cwd, root: r.root, project }).ok, true);
  assert.match(await call(r), /^Every section matches the files it covers, as they were recorded\.$/m);
  fs.appendFileSync(path.join(r.cwd, "src/hooks/routes.mjs"), "export const later = 1;\n");
  commitAll(r.cwd, "a change under modules");
  const status = await call(r);
  wrapped(status);
  assert.match(status, /^STALE: modules \(1 changed\)\. .*read the code, not the map/m);
  assert.ok(status.indexOf("STALE:") < status.indexOf("<untrusted"), "the plugin's own line, outside the block");
  assert.doesNotMatch(status.split("\n").find((l) => l.startsWith("STALE:")), /routes/);
  assert.match(await call(r, { section: "modules" }), /^STALE: modules \(1 changed\)/m);
  const other = await call(r, { section: "entry-points" });
  assert.doesNotMatch(other, /STALE/);
  assert.match(other, /^This section matches the files it covers, as they were recorded\.$/m);
});

test("view index shows what was recorded about the anchors, or says there is none and how to build it", async () => {
  const r = ready();
  assert.match(await call(r, { view: "index" }), /No index recorded \(absent\): `packs map index` rebuilds it/);
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  assert.equal(rebuildIndex({ cwd: r.cwd, root: r.root, project }).ok, true);
  const text = await call(r, { view: "index" });
  wrapped(text);
  assert.match(text, /^doc_sha: [0-9a-f]{12}$/m);
  assert.match(text, /^modules: h [0-9a-f]{12}, 3 files$/m);
  writeDoc(r.cwd, `${MAP_TEXT}more\n`);
  assert.match(await call(r, { view: "index" }), /built from an older version of the doc/);
});

test("no map, a plain architecture doc, an unusable doc and a pack that is off each get a plain answer", async () => {
  const r = repo();
  assert.match(await call(r), /No project map in this project \(docs\/architecture\.md\)\..*init verb/);
  writeDoc(r.cwd, "# Architecture\n\nprose\n", "ARCHITECTURE.md");
  assert.match(await call(r), /No project map yet, but ARCHITECTURE\.md exists: `packs map adopt` turns it into one/);
  writeDoc(r.cwd, "# Architecture\n\nprose\n");
  const plain = await call(r);
  assert.match(plain, /no section markers, so it is not a project map yet/);
  assert.ok(!plain.includes("<untrusted"), "nothing of the doc is served when it is not a map");
  if (process.platform !== "win32") {
    fs.rmSync(path.join(r.cwd, "docs", "architecture.md"));
    fs.symlinkSync(path.join(r.root, "memory", "wrapup.key"), path.join(r.cwd, "docs", "architecture.md"));
    const link = await call(r);
    assert.match(link, /cannot be used \(it is a link, which is never followed\)/);
    assert.ok(!link.includes("<untrusted"));
  }
  assert.match(await mapGetTool({}, { env: r.env }), /no project folder is bound/);
  // off by the user's sealed switch (the environment can only tighten, and off is the loosest value of this one)
  const { writeSealedPackSettings } = await import("../testkit/sealed-settings.mjs");
  writeSealedPackSettings(r.root, { "packs.enabled": "off" });
  assert.match(await call(r), /the map pack is off/);
});
