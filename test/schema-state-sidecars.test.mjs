// The read-only version check (schemaState) cleans up the -wal/-shm its read-only open created. It must never do that by deleting
// them by path: a process that opened the store after the check (the detached migrate job creating it) may have committed into that
// -wal, and the commit would be lost (the store then stays "older" with the job gone and nothing logged: the plugin-remember flake).
// And the cleanup must never change a store: a -wal with frames and no -shm is left alone, untouched. Run on each SQLite driver here.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { availableDrivers, openDatabase } from "../src/memory/driver.mjs";
import { releaseSidecars, schemaState } from "../src/memory/sqlite.mjs";

const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-sidecars-")));
const has = (db, t) => Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
const b64 = (f) => fs.readFileSync(f).toString("base64");
const drivers = await availableDrivers();

for (const driver of ["better-sqlite3", "node:sqlite"]) {
  const t = (name, fn) =>
    test(`${name} (${driver})`, { skip: !drivers.includes(driver) && `${driver} is not available here` }, async () => {
      const saved = process.env.AD_SQLITE_DRIVER;
      process.env.AD_SQLITE_DRIVER = driver;
      const dir = tmp();
      try {
        await fn(dir);
      } finally {
        if (saved === undefined) delete process.env.AD_SQLITE_DRIVER;
        else process.env.AD_SQLITE_DRIVER = saved;
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

  t("releaseSidecars never loses a commit of a connection that opened after the check", async (dir) => {
    const file = path.join(dir, "episodic.db");
    // The writer opened (its -wal and -shm exist, still empty) after a reader's existence check said they were absent.
    const w = await openDatabase(file);
    w.exec("PRAGMA journal_mode = WAL");
    w.prepare("SELECT count(*) FROM sqlite_master").get(); // the first read attaches the WAL
    assert.ok(fs.existsSync(`${file}-wal`) && fs.existsSync(`${file}-shm`));
    await releaseSidecars(file, ["-wal", "-shm"]); // the reader's tidy-up, claiming it made them
    // Another reader is open when the writer closes, so the writer is not the last connection and cannot checkpoint at its close: a
    // commit lives only in the -wal. (Deleting the sidecars by path, as this used to, lost it.)
    const poll = await openDatabase(file, { readonly: true });
    poll.prepare("SELECT count(*) FROM sqlite_master").get();
    w.exec("CREATE TABLE schema_version (version INTEGER); INSERT INTO schema_version VALUES (1)");
    w.close();
    poll.close();
    const r = await openDatabase(file, { readonly: true });
    try {
      assert.ok(has(r, "schema_version"), "the writer's commit survived the reader's tidy-up");
    } finally {
      r.close();
    }
  });

  t("schemaState leaves no -wal or -shm behind on a store nobody else has open, and writes nothing", async (dir) => {
    const file = path.join(dir, "episodic.db");
    const w = await openDatabase(file);
    w.exec("PRAGMA journal_mode = WAL; CREATE TABLE schema_version (version INTEGER); INSERT INTO schema_version VALUES (1)");
    w.close();
    const before = fs.readdirSync(dir).sort();
    const bytes = b64(file);
    assert.equal((await schemaState(file)).state, "older");
    assert.deepEqual(fs.readdirSync(dir).sort(), before);
    assert.equal(b64(file), bytes);
  });

  t("a non-empty -wal with no -shm (a crash, a copied store) is left alone: the main file and the -wal keep their bytes", async (dir) => {
    const src = path.join(dir, "src.db");
    const w = await openDatabase(src);
    w.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE schema_version (version INTEGER); INSERT INTO schema_version VALUES (7)");
    // A copy taken while the writer holds frames the main file lacks: no -shm with it.
    const file = path.join(dir, "episodic.db");
    for (const x of ["", "-wal"]) fs.copyFileSync(src + x, file + x);
    w.close();
    assert.ok(fs.statSync(`${file}-wal`).size > 0 && !fs.existsSync(`${file}-shm`));
    const [main, wal] = [b64(file), b64(`${file}-wal`)];
    const s = await schemaState(file);
    assert.ok(["current", "older", "newer"].includes(s.state), s.state);
    assert.equal(b64(file), main, "the version check did not change the main file");
    assert.equal(b64(`${file}-wal`), wal, "and did not replay or remove the log");
    await releaseSidecars(file, ["-wal", "-shm"]);
    assert.equal(b64(file), main);
    assert.equal(b64(`${file}-wal`), wal);
  });

  t("releaseSidecars never creates a store", async (dir) => {
    await releaseSidecars(path.join(dir, "none.db"));
    assert.deepEqual(fs.readdirSync(dir), []);
    assert.equal(await openDatabase(path.join(dir, "none.db"), { mustExist: true }), null);
    assert.deepEqual(fs.readdirSync(dir), []);
  });
}
