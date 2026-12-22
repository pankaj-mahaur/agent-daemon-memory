// What the catalog remembers about an install, and what it may take back: only a file that is still
// the bytes it wrote, reached through no link, inside the folder it installs into.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LEDGER_MAX, MARKER, USER_KEY, catalogLedgerFile, dropInstall, installRows, markerText, openCatalogLedger, readMarker, recordInstall, rowDecision, saveCatalogLedger } from "../src/catalog/runtime/ledger.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-cat-ledger-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const POSIX = { skip: process.platform === "win32" };
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return sha(text);
};

const ITEM = { id: "orchard-check", version: "1.0.0", sha: "a".repeat(64) };
let n = 0;
/** One skill installed on disk and in a fresh ledger. */
function installed({ scope = "project" } = {}) {
  const top = path.join(TMP, `w-${++n}`);
  const base = scope === "project" ? path.join(top, "repo") : path.join(top, "home", "skills");
  const dir = scope === "project" ? path.join(base, "tools", "skills") : base;
  const folder = path.join(dir, "orchard-check");
  const files = [
    { path: "orchard-check/SKILL.md", sha256: put(path.join(folder, "SKILL.md"), "# Orchard\n") },
    { path: "orchard-check/references/notes.md", sha256: put(path.join(folder, "references", "notes.md"), "notes\n") },
  ];
  put(path.join(folder, MARKER), markerText({ ...ITEM, installedAt: "2030-01-01T00:00:00.000Z", scope, as: "orchard-check", host: "first", base: "b" }));
  const ledger = { schemaVersion: 2, items: [] };
  const at = { host: "first", scope, key: scope === "user" ? USER_KEY : "prj_orchard", area: "skills", name: "orchard-check" };
  recordInstall(ledger, { ...at, dir, item: ITEM, files });
  const rows = installRows(ledger, at);
  return { top, base, dir, folder, ledger, at, rows, files, decide: (row) => rowDecision(row, { base, dir }) };
}
const file = (w, name) => w.rows.files.find((r) => r.locator.path === `orchard-check/${name}`);

test("an install is one item row and a row for each file; a project's rows hold its key and no path", () => {
  const w = installed();
  assert.equal(w.rows.item.kind, "catalog-item");
  assert.deepEqual(w.rows.item.value, ITEM);
  assert.deepEqual(w.rows.files.map((r) => [r.kind, r.locator.path, r.value.sha256]), w.files.map((f) => ["catalog-file", f.path, f.sha256]));
  for (const r of w.ledger.items) {
    assert.equal(r.file, null);
    assert.equal(r.locator.key, "prj_orchard");
  }
  assert.ok(!JSON.stringify(w.ledger).includes(TMP), "no folder of the user's in a project row");
  const user = installed({ scope: "user" });
  assert.equal(file(user, "SKILL.md").file, path.join(user.folder, "SKILL.md"), "a user row says which account's folder");
  assert.equal(user.rows.item.file, user.folder);
});

test("a second record of the same install replaces its rows and keeps when it was first made", () => {
  const w = installed();
  const first = w.rows.item.installedAt;
  recordInstall(w.ledger, { ...w.at, dir: w.dir, item: { ...ITEM, version: "1.1.0" }, files: [w.files[0]], now: new Date("2031-01-01T00:00:00Z") });
  const rows = installRows(w.ledger, w.at);
  assert.equal(rows.item.value.version, "1.1.0");
  assert.equal(rows.item.installedAt, first);
  assert.deepEqual(rows.files.map((r) => r.locator.path), ["orchard-check/SKILL.md"], "a file the new version dropped has no row");
  assert.equal(w.ledger.items.length, 2);
  // Another project's install of the same name is its own.
  recordInstall(w.ledger, { ...w.at, key: "prj_meadow", dir: w.dir, item: ITEM, files: w.files });
  dropInstall(w.ledger, w.at);
  assert.deepEqual([...new Set(w.ledger.items.map((r) => r.locator.key))], ["prj_meadow"]);
  assert.deepEqual(installRows(w.ledger, w.at), { item: null, files: [] });
});

test("a name, key or path that could leave the folder is refused when it is recorded", () => {
  const w = installed();
  const bad = (change) => assert.throws(() => recordInstall(w.ledger, { ...w.at, dir: w.dir, item: ITEM, files: w.files, ...change }), /catalog ledger/, JSON.stringify(change));
  bad({ name: "../up" });
  bad({ key: "a/b" });
  bad({ key: USER_KEY });
  bad({ scope: "user" });
  bad({ area: "elsewhere" });
  for (const p of ["../x", "orchard-check/../x", "/etc/x", "orchard-check//x", "other/SKILL.md", "orchard-check\\x", "orchard-check/.", "C:/x"]) bad({ files: [{ path: p, sha256: "0".repeat(64) }] });
});

test("unchanged files go; an edited one stays; a deleted one is gone", () => {
  for (const scope of ["project", "user"]) {
    const w = installed({ scope });
    assert.deepEqual(w.decide(file(w, "SKILL.md")), { action: "remove" }, scope);
    assert.deepEqual(w.decide(w.rows.item), { action: "remove" }, scope);
    fs.appendFileSync(path.join(w.folder, "SKILL.md"), "my own line\n");
    assert.deepEqual(w.decide(file(w, "SKILL.md")), { action: "keep", why: "you changed it" });
    fs.rmSync(path.join(w.folder, "references"), { recursive: true });
    assert.deepEqual(w.decide(file(w, "references/notes.md")), { action: "gone" });
  }
});

test("a folder without its marker, or with another one, is not taken", () => {
  const w = installed();
  const marker = path.join(w.folder, MARKER);
  put(marker, markerText({ ...ITEM, id: "meadow-check" }));
  assert.equal(w.decide(w.rows.item).action, "keep");
  put(marker, markerText({ ...ITEM, version: "9.0.0" }));
  assert.deepEqual(w.decide(w.rows.item), { action: "keep", why: "you changed it" });
  fs.rmSync(marker);
  assert.equal(w.decide(w.rows.item).action, "keep");
  fs.rmSync(w.folder, { recursive: true });
  assert.deepEqual(w.decide(w.rows.item), { action: "gone" });
});

test("a link in the way is never followed, even to the same bytes", POSIX, () => {
  for (const linked of ["file", "folder", "above"]) {
    const w = installed();
    const target = linked === "file" ? path.join(w.folder, "SKILL.md") : linked === "folder" ? w.folder : path.join(w.base, "tools");
    const away = path.join(w.top, "away");
    fs.renameSync(target, away);
    fs.symlinkSync(away, target);
    assert.equal(w.decide(file(w, "SKILL.md")).action, "keep", linked);
    // With the folder itself behind a link, its marker is not believed either.
    if (linked !== "file") assert.equal(w.decide(w.rows.item).action, "keep", linked);
  }
});

test("a row edited by hand cannot reach outside the install folder", () => {
  const w = installed({ scope: "user" });
  const outside = path.join(w.top, "home", "private.md");
  const hash = put(outside, "private\n");
  const row = file(w, "SKILL.md");
  for (const forged of [
    { ...row, file: outside },
    { ...row, file: outside, locator: { ...row.locator, path: "../private.md" }, value: { sha256: hash } },
    { ...row, locator: { ...row.locator, path: "orchard-check/../../private.md" } },
  ]) assert.equal(w.decide(forged).action, "keep", forged.locator.path);
});

test("the marker is read only when it is a plain, small file that says what it is", POSIX, () => {
  const w = installed();
  assert.equal(readMarker(w.folder).id, "orchard-check");
  const marker = path.join(w.folder, MARKER);
  for (const text of ["not json", "[]", '{"schema":2,"id":"orchard-check"}', `{"schema":1,"id":"orchard-check","pad":"${"x".repeat(9000)}"}`]) {
    put(marker, text);
    assert.equal(readMarker(w.folder), null, text.slice(0, 20));
  }
  fs.rmSync(marker);
  put(path.join(w.top, "m.json"), markerText(ITEM));
  fs.symlinkSync(path.join(w.top, "m.json"), marker);
  assert.equal(readMarker(w.folder), null);
});

test("the ledger is the catalog's own file, holds at most the cap, and a newer one is left alone", async () => {
  const root = path.join(TMP, "root");
  assert.deepEqual(openCatalogLedger(root).ledger.items, []);
  const w = installed();
  assert.equal(await saveCatalogLedger(root, w.ledger), null);
  assert.equal(catalogLedgerFile(root), path.join(root, "memory", "ledger-catalog.json"));
  assert.deepEqual(openCatalogLedger(root).ledger.items, w.ledger.items);
  assert.ok(!fs.existsSync(path.join(root, "memory", "ledger.json")), "the memory installer's ledger is not touched");
  const full = { schemaVersion: 2, items: Array.from({ length: LEDGER_MAX + 1 }, (_, i) => ({ ...w.rows.item, id: `i${i}` })) };
  assert.match(await saveCatalogLedger(root, full), /400/);
  assert.equal(openCatalogLedger(root).ledger.items.length, w.ledger.items.length, "nothing written");
  fs.writeFileSync(catalogLedgerFile(root), '{"schemaVersion":3,"items":[]}');
  assert.match(openCatalogLedger(root).refuse, /newer version/);
});
