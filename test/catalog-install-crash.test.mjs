// A process that dies between the renames of an install, update or uninstall leaves no half item, and
// the next write finishes the job. Each death is a real one, in a child process. Temp homes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { verifyInstalls } from "../src/catalog/runtime/doctor.mjs";
import { statusRows } from "../src/catalog/runtime/drift.mjs";
import { applyInstall, applyUninstall } from "../src/catalog/runtime/install.mjs";
import { applyUpdate } from "../src/catalog/runtime/update.mjs";
import { dataFor, everyKind, exists, read, skillItem, snapshot, world, VERSION } from "../testkit/catalog-install.mjs";
import { REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";

const DIED = 9;
const url = (rel) => JSON.stringify(pathToFileURL(path.join(REPO_ROOT, rel)).href);

/** Run one engine call in a child that exits at `at`. */
function dieAt(t, w, data, at, call) {
  const script = `
    import { openCatalog } from ${url("src/catalog/runtime/serve.mjs")};
    import { installContext } from ${url("src/catalog/runtime/installed.mjs")};
    import * as install from ${url("src/catalog/runtime/install.mjs")};
    import * as update from ${url("src/catalog/runtime/update.mjs")};
    const env = process.env;
    const ctx = installContext({ index: openCatalog({ env, dirs: [${JSON.stringify(data)}], version: ${JSON.stringify(VERSION)} }), cwd: ${JSON.stringify(w.project)}, env });
    const step = (name) => { if (name === ${JSON.stringify(at)}) process.exit(${DIED}); };
    await ${call};
  `;
  const env = { ...process.env, ...w.env };
  delete env.CLAUDE_PROJECT_DIR;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { env, cwd: tempDir(t), encoding: "utf8", timeout: 30_000 });
  assert.equal(run.status, DIED, run.stderr);
}

const folder = (w) => path.join(w.project, ".claude", "skills", "orchard-check");
const staging = (w) => path.join(w.project, ".claude", "skills", ".catalog-staging");
const v2 = (t) => dataFor(t, everyKind({ "orchard-check": skillItem("orchard-check", { v: 2, text: "Count twice.", links: { requires: ["crate-rule"] }, changes: [{ v: 2, date: "2026-12-21", note: "[content] Twice." }] }) }));

/** The folder is absent, or it is one whole install: SKILL.md, its marker and its own references agree. */
function whole(w) {
  if (!exists(folder(w))) return "absent";
  const marker = JSON.parse(read(folder(w), ".ad-catalog.json"));
  assert.match(read(folder(w), "SKILL.md"), new RegExp(`catalog-sha: "${marker.sha}"`));
  assert.equal(exists(folder(w), "references", "scale-notes.md"), marker.version === 1);
  return marker.version;
}

for (const at of ["staged", "moved", "placed"]) {
  test(`install dies at "${at}": no half item, and a second install finishes it`, async (t) => {
    const w = world(t);
    const data = dataFor(t);
    dieAt(t, w, data, at, `install.applyInstall(ctx, { ids: ["orchard-check"] }, { step })`);
    assert.equal(whole(w), at === "placed" ? 1 : "absent");
    const done = await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
    assert.equal(done.done, true, done.refusals.join("; "));
    assert.equal(whole(w), 1);
    assert.equal(exists(staging(w)), false);
    assert.deepEqual(verifyInstalls(w.ctx(data)).flatMap((r) => r.problems), []);
  });

  test(`update dies at "${at}": the old or the new item is there, and a second update finishes it`, async (t) => {
    const w = world(t);
    await applyInstall(w.ctx(dataFor(t)), { ids: ["orchard-check"] });
    fs.writeFileSync(path.join(folder(w), "mine.md"), "mine\n");
    const data = v2(t);
    dieAt(t, w, data, at, `update.applyUpdate(ctx, {}, { step })`);
    // Between the two renames the folder is beside itself, still whole, in the staging folder.
    const between = at === "moved" ? "absent" : at === "placed" ? 2 : 1;
    assert.equal(whole(w), between);
    await applyUpdate(w.ctx(data));
    assert.equal(whole(w), 2);
    assert.equal(read(folder(w), "mine.md"), "mine\n", "a file of the user's stays");
    assert.equal(exists(staging(w)), false);
    assert.equal(statusRows(w.ctx(data))[0].state, "current");
    assert.deepEqual(verifyInstalls(w.ctx(data)).flatMap((r) => r.problems), []);
  });
}

test("uninstall dies after the folder is moved away: nothing half is left", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const before = snapshot(w.home);
  await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  dieAt(t, w, data, "moved", `install.applyUninstall(ctx, { all: true }, { step })`);
  assert.equal(exists(folder(w)), false);
  await applyUninstall(w.ctx(data), { all: true });
  assert.equal(exists(staging(w)), false);
  assert.equal(statusRows(w.ctx(data)).filter((r) => r.state !== "missing").length, 0);
  // The record still knows which folders the install made; a later install and uninstall tidy up.
  await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  await applyUninstall(w.ctx(data), { all: true });
  assert.equal(exists(folder(w)), false);
  assert.ok(Object.keys(snapshot(w.home)).every((k) => k in before || k.startsWith("work/orchard/.claude")));
});

test("a folder moved aside is not thrown away when its place was taken again before the next write", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  fs.writeFileSync(path.join(folder(w), "mine.md"), "mine\n");
  dieAt(t, w, v2(t), "moved", `update.applyUpdate(ctx, {}, { step })`);
  fs.mkdirSync(folder(w)); // the user, or a checkout, puts something back
  fs.writeFileSync(path.join(folder(w), "other.md"), "other\n");

  const warned = [];
  const hear = (warning) => warned.push(warning.message);
  process.on("warning", hear);
  t.after(() => process.off("warning", hear));
  await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
  await new Promise((done) => setImmediate(done));
  const kept = path.join(w.project, ".claude", "catalog-kept", "orchard-check");
  assert.equal(read(kept, "mine.md"), "mine\n");
  assert.equal(read(folder(w), "other.md"), "other\n");
  assert.equal(exists(staging(w)), false);
  assert.ok(warned.some((line) => line.includes("catalog-kept")), warned.join("; "));
});
