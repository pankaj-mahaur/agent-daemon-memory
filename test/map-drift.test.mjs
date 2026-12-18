// M2: map drift (src/packs/map/drift.mjs; plan 4.3), deterministic and in a real repository: a section is stale when the files its anchors cover
// changed since the index was built. Blob ids decide: a pure rename (R100), a rename that also edited the file (partial, git's own rename
// detection from the index's commit), a delete, a modify, an added file. A change that touches no anchor is no drift.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, git, mapped } from "../testkit/map-drift-fixtures.mjs";
import { checkDrift, driftLines, staleIds } from "../src/packs/map/drift.mjs";

after(cleanup);

const BIG = Array.from({ length: 40 }, (_, i) => `export const line${i} = ${i};`).join("\n") + "\n";
const mv = (cwd, a, b) => {
  fs.mkdirSync(path.dirname(path.join(cwd, b)), { recursive: true });
  git(cwd, ["mv", a, b]);
};
const section = (r, id) => r.sections.find((s) => s.id === id);

test("nothing changed: fresh, every section matches", () => {
  const m = mapped();
  const r = checkDrift(m.drift());
  assert.equal(r.state, "fresh");
  assert.deepEqual(r.sections.map((s) => [s.id, s.status]), [["modules", "fresh"], ["entry-points", "fresh"]]);
  assert.equal(r.history, "same");
  assert.deepEqual(staleIds(r), []);
  assert.match(driftLines(r)[0], /^drift: none/);
});

test("a change that touches no anchor is no drift", () => {
  const m = mapped();
  fs.writeFileSync(path.join(m.cwd, "README.md"), "# changed\n");
  fs.writeFileSync(path.join(m.cwd, "extra.mjs"), "x\n");
  commitAll(m.cwd, "elsewhere");
  assert.equal(checkDrift(m.drift()).state, "fresh");
});

test("R100: a file renamed unchanged is found by its blob, inside the section and out of it", () => {
  const m = mapped();
  mv(m.cwd, "src/hooks/routes.mjs", "src/hooks/router.mjs"); // inside the anchored folder
  mv(m.cwd, "bin/cli.mjs", "tools/cli.mjs"); // out of every anchor
  commitAll(m.cwd, "renames");
  const r = checkDrift(m.drift());
  assert.equal(r.state, "stale");
  assert.deepEqual(section(r, "modules").changes, [{ kind: "renamed", path: "src/hooks/routes.mjs", to: "src/hooks/router.mjs" }]); // not also "added"
  assert.deepEqual(section(r, "entry-points").changes, [{ kind: "renamed", path: "bin/cli.mjs", to: "tools/cli.mjs" }]);
  assert.equal(r.history, "ahead");
});

test("partial: a file moved and edited is a rename by git's detection from the index's commit, not a delete", () => {
  const m = mapped({ "src/hooks/routes.mjs": BIG });
  // (the index of `mapped` was built with BIG in place)
  mv(m.cwd, "src/hooks/routes.mjs", "lib/routes.mjs");
  fs.writeFileSync(path.join(m.cwd, "lib/routes.mjs"), BIG.replace("line3 = 3", "line3 = 33"));
  commitAll(m.cwd, "move and edit");
  const r = checkDrift(m.drift());
  assert.deepEqual(section(r, "modules").changes, [{ kind: "renamed", path: "src/hooks/routes.mjs", to: "lib/routes.mjs", partial: true }]);
  assert.match(driftLines(r).join("\n"), /renamed src\/hooks\/routes\.mjs -> lib\/routes\.mjs \(and edited\)/);
});

test("a file removed with no copy is deleted; a file with new content is modified; a new tracked file under an anchor is added", () => {
  const m = mapped();
  git(m.cwd, ["rm", "-q", "src/wrapup/apply.mjs"]);
  fs.writeFileSync(path.join(m.cwd, "src/hooks/dispatch.mjs"), "export const a = 'new';\n");
  fs.writeFileSync(path.join(m.cwd, "src/hooks/fresh.mjs"), "export const f = 1;\n");
  commitAll(m.cwd, "mixed");
  const ch = section(checkDrift(m.drift()), "modules").changes;
  assert.deepEqual(ch.map((c) => [c.kind, c.path]).sort(), [["added", "src/hooks/fresh.mjs"], ["deleted", "src/wrapup/apply.mjs"], ["modified", "src/hooks/dispatch.mjs"]]);
});

test("only the stale section is stale; the other stays fresh; a staged (not committed) change counts, an unstaged one does not", () => {
  const m = mapped();
  fs.writeFileSync(path.join(m.cwd, "bin/cli.mjs"), "unstaged\n");
  assert.equal(checkDrift(m.drift()).state, "fresh");
  git(m.cwd, ["add", "bin/cli.mjs"]);
  const r = checkDrift(m.drift());
  assert.deepEqual(staleIds(r), ["entry-points"]);
  assert.equal(section(r, "modules").status, "fresh");
});

test("the listed changes are capped, with a count of the rest", () => {
  const files = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src/wrapup/f${i}.mjs`, `v${i}\n`]));
  const m = mapped(files);
  for (const p of Object.keys(files)) fs.writeFileSync(path.join(m.cwd, p), "changed\n");
  commitAll(m.cwd, "many");
  const s = section(checkDrift(m.drift()), "modules");
  assert.equal(s.changes.length, 6);
  assert.equal(s.more, 4);
});

test("never an error: no map, no index, not a repository, no time", () => {
  const m = mapped();
  fs.rmSync(path.join(m.cwd, "docs/architecture.md"));
  assert.equal(checkDrift(m.drift()).state, "unknown");
  const n = mapped();
  assert.equal(checkDrift(n.drift({ project: "nope-nope-nope-nope" })).state, "unknown");
  assert.equal(checkDrift({ cwd: "/nonexistent-dir-xyz", env: n.env }).state, "unknown");
  assert.equal(checkDrift(n.drift({ deadline: Date.now() - 1 })).state, "unknown");
  assert.equal(checkDrift({}).state, "unknown");
});

test("an empty file removed is deleted, not renamed to some other empty file; two same-content candidates with no single same-name one are not guessed", () => {
  const m = mapped({ "src/wrapup/empty.mjs": "", "other/empty.mjs": "", "src/hooks/a.mjs": "dup\n" });
  git(m.cwd, ["rm", "-q", "src/wrapup/empty.mjs"]);
  git(m.cwd, ["rm", "-q", "src/hooks/a.mjs"]);
  fs.mkdirSync(path.join(m.cwd, "x"));
  fs.mkdirSync(path.join(m.cwd, "y"));
  fs.writeFileSync(path.join(m.cwd, "x/p.mjs"), "dup\n");
  fs.writeFileSync(path.join(m.cwd, "y/q.mjs"), "dup\n");
  commitAll(m.cwd, "ambiguous");
  const ch = section(checkDrift(m.drift()), "modules").changes;
  assert.deepEqual(ch.map((c) => [c.kind, c.path]).sort(), [["deleted", "src/hooks/a.mjs"], ["deleted", "src/wrapup/empty.mjs"]]);
});

test("a section added by hand that the index has no record of is stale (unindexed), the others are judged as before", () => {
  const m = mapped();
  const doc = fs.readFileSync(path.join(m.cwd, "docs/architecture.md"), "utf8") + "\n<!-- map:section id=flows anchors=src/hooks/ -->\n## Flows\n\n- Events go through `src/hooks/dispatch.mjs`.\n";
  fs.writeFileSync(path.join(m.cwd, "docs/architecture.md"), doc);
  const r = checkDrift(m.drift());
  assert.deepEqual(r.sections.map((s) => [s.id, s.status]), [["modules", "fresh"], ["entry-points", "fresh"], ["flows", "stale"]]);
  assert.deepEqual(r.sections[2].changes, [{ kind: "unindexed", path: null }]);
});

test("applying a patch to one stale section does not make the others look fresh (keepStale); a full `packs map index` does", async () => {
  const { rebuildIndex } = await import("../src/packs/map/map-index.mjs");
  const m = mapped();
  fs.writeFileSync(path.join(m.cwd, "src/hooks/dispatch.mjs"), "changed\n");
  fs.writeFileSync(path.join(m.cwd, "bin/cli.mjs"), "changed\n");
  commitAll(m.cwd, "both change");
  assert.deepEqual(staleIds(checkDrift(m.drift())), ["modules", "entry-points"]);
  // the user applies a patch of the modules section only
  const p = path.join(m.cwd, "docs/architecture.md");
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace("Two engines share one repository.", "Two engines share one repo, as patched."));
  commitAll(m.cwd, "patch modules");
  assert.equal(rebuildIndex({ cwd: m.cwd, root: m.root, project: m.project, keepStale: true }).ok, true);
  assert.deepEqual(staleIds(checkDrift(m.drift())), ["entry-points"]);
  assert.equal(rebuildIndex({ cwd: m.cwd, root: m.root, project: m.project }).ok, true);
  assert.deepEqual(staleIds(checkDrift(m.drift())), []);
});
