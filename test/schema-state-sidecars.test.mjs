// The read-only version check (schemaState) cleans up the -wal/-shm its read-only open created. It must never do that by deleting
// them by path: a process that opened the store after the check (the detached migrate job creating it) may have committed into that
// -wal, and the commit would be lost (the store then stays "older" with the job gone and nothing logged: the plugin-remember flake).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../src/memory/driver.mjs";
import { releaseSidecars, schemaState } from "../src/memory/sqlite.mjs";

const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-sidecars-")));
const has = (db, t) => Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));

test("releaseSidecars never loses a commit of a connection that opened after the check", async () => {
  const dir = tmp();
  try {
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
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("schemaState leaves no -wal or -shm behind on a store nobody else has open, and writes nothing", async () => {
  const dir = tmp();
  try {
    const file = path.join(dir, "episodic.db");
    const w = await openDatabase(file);
    w.exec("PRAGMA journal_mode = WAL; CREATE TABLE schema_version (version INTEGER); INSERT INTO schema_version VALUES (1)");
    w.close();
    const before = fs.readdirSync(dir).sort();
    const bytes = fs.readFileSync(file).toString("base64");
    assert.equal((await schemaState(file)).state, "older");
    assert.deepEqual(fs.readdirSync(dir).sort(), before);
    assert.equal(fs.readFileSync(file).toString("base64"), bytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("releaseSidecars never creates a store", async () => {
  const dir = tmp();
  try {
    await releaseSidecars(path.join(dir, "none.db"));
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
