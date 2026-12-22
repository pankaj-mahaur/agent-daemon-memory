// P0.2: packs/stores.mjs lists every folder the packs keep data in, and export, purge, forget and the uninstall report iterate that list.
// One test enumerates what a full run of the stores creates and fails on a folder that is not listed. The key lifecycle lives here too:
// records that cannot be verified report "integrity failed, key changed", and purge and forget never delete the key without its records.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIR_STORES, LOG_STORES, RECORD_STORES, listProjects, listRecords, readRecord, readRecordChecked, writeRecord } from "../src/packs/store.mjs";
import { PACK_EPOCH_REL, PACK_KEY_REL, PACK_SETTINGS_REL, PACK_STORES, exportExcluded, forgetProject, purgeAll, recordsRemain, storeDirs, storeIntegrity, uninstallLeftovers } from "../src/packs/stores.mjs";
import { agentKeyPath, readAgentKey } from "../src/security/agent-seal.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pstores-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
};
const POSIX = { skip: process.platform === "win32" };
/** The user's switches and their epoch, as a settings write leaves them (content does not matter here). */
function putSettings(root) {
  fs.mkdirSync(path.join(root, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "pack-settings.json"), "{}");
  fs.writeFileSync(path.join(root, "hooks", "pack-settings-epoch.json"), "{}");
}
const A = "prj_aaa";
const B = "prj_bbb";

/** A full run of the stores: every record store gets a record for two projects, every log store a month file, every dir store a file. */
function fullRun(root) {
  for (const store of Object.keys(RECORD_STORES)) for (const p of [A, B]) writeRecord(root, store, p, "r1", { store, p });
  for (const store of LOG_STORES) for (const p of [A, B]) {
    fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
    fs.writeFileSync(path.join(root, "memory", store, p, "2026-12.jsonl"), '{"t":1}\n');
  }
  for (const store of DIR_STORES) for (const p of [A, B]) {
    fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
    fs.writeFileSync(path.join(root, "memory", store, p, "SKILL.md"), "mine\n");
  }
}

test("every folder a full run creates under memory/ is in the list, and every listed store is created", () => {
  const root = fresh();
  fullRun(root);
  const made = fs.readdirSync(path.join(root, "memory"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const listed = PACK_STORES.map((s) => s.id).sort();
  assert.deepEqual(made, listed, "a store the packs write must be listed in packs/stores.mjs (and the other way round)");
  assert.deepEqual(fs.readdirSync(path.join(root, "memory")).filter((f) => !listed.includes(f)), ["pack-agent.key"]);
  assert.equal(new Set(listed).size, listed.length);
  for (const s of PACK_STORES) assert.notEqual(s.pack, "unknown", `${s.id} has no pack`);
  assert.deepEqual([...new Set(PACK_STORES.map((s) => s.pack))].sort(), ["catalog", "evolve", "handoff", "map", "plan"]);
  assert.deepEqual(storeDirs(root).map((s) => s.dir), PACK_STORES.map((s) => path.join(root, "memory", s.id)));
  assert.ok(Object.isFrozen(PACK_STORES));
});

test("no source file under src/packs names a memory/ folder that is not in the list", () => {
  const known = new Set([...PACK_STORES.map((s) => s.id), "pack-agent", "pack-settings"]); // (the last two are files)
  const base = fileURLToPath(new URL("../src/packs", import.meta.url));
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".mjs") && files.push(path.join(d, e.name)));
  };
  walk(base);
  assert.ok(files.length >= 5);
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    for (const m of text.matchAll(/["'`]memory["'`]\s*,\s*["'`]([A-Za-z][\w.-]*)["'`]|["'`]memory\/([A-Za-z][\w-]*)/g)) {
      const name = (m[1] ?? m[2]).replace(/\.\w+$/, "");
      assert.ok(known.has(name), `${path.basename(f)} names memory/${name}: add it to packs/store.mjs and packs/stores.mjs`);
    }
  }
});

test("export leaves out every store, the key and the settings", () => {
  const ex = exportExcluded();
  for (const s of PACK_STORES) assert.ok(ex.includes(`memory/${s.id}`), s.id);
  assert.ok(ex.includes(PACK_KEY_REL) && ex.includes(PACK_SETTINGS_REL) && ex.includes(PACK_EPOCH_REL));
  assert.equal(PACK_KEY_REL, "memory/pack-agent.key");
  assert.equal(PACK_SETTINGS_REL, "memory/pack-settings.json");
  assert.equal(PACK_EPOCH_REL, "hooks/pack-settings-epoch.json");
  assert.ok(Object.isFrozen(ex));
});

test("the uninstall report names what exists (stores, key, settings) and nothing else", () => {
  const root = fresh();
  assert.deepEqual(uninstallLeftovers(root), []);
  fullRun(root);
  putSettings(root);
  fs.writeFileSync(path.join(root, "memory", "unrelated.json"), "{}");
  assert.deepEqual(uninstallLeftovers(root).sort(), [...PACK_STORES.map((s) => s.rel), PACK_KEY_REL, PACK_SETTINGS_REL, PACK_EPOCH_REL].sort());
});

test("forget removes one project from every store; the other project, the key and the settings stay", () => {
  const root = fresh();
  fullRun(root);
  putSettings(root);
  const key = readAgentKey(root);
  const r = forgetProject(root, A);
  assert.deepEqual(r.removed.sort(), PACK_STORES.map((s) => s.id).sort());
  assert.deepEqual(r.failed, []);
  for (const s of PACK_STORES) {
    assert.equal(fs.existsSync(path.join(root, "memory", s.id, A)), false, `${s.id}/${A}`);
    assert.equal(fs.existsSync(path.join(root, "memory", s.id, B)), true, `${s.id}/${B}`);
  }
  assert.equal(readAgentKey(root), key);
  assert.equal(readRecord(root, "plans", B, "r1").p, B, "the other project's record still verifies");
  assert.ok(fs.existsSync(path.join(root, "memory", "pack-settings.json")));
  assert.deepEqual(forgetProject(root, A), { removed: [], failed: [], reasons: {} }, "again: nothing to do");
  // The last project: the key still stays.
  forgetProject(root, B);
  assert.equal(recordsRemain(root), false, "the store folders are empty: no record remains");
  assert.deepEqual(listProjects(root, "plans"), []);
  assert.equal(readAgentKey(root), key);
  for (const bad of ["", "..", "a/b", ".x", undefined]) assert.throws(() => forgetProject(root, bad), /bad project key/);
});

test("forget never follows a link: a store folder that is a link is reported, and the target is untouched", POSIX, () => {
  const root = fresh();
  const out = path.join(TMP, "forget-out");
  fs.mkdirSync(path.join(out, A), { recursive: true });
  fs.writeFileSync(path.join(out, A, "keep.txt"), "keep");
  fs.symlinkSync(out, path.join(root, "memory", "plans"));
  const r = forgetProject(root, A);
  assert.deepEqual(r.failed, ["plans"]);
  assert.equal(fs.readFileSync(path.join(out, A, "keep.txt"), "utf8"), "keep");
  // A project folder that is a link is unlinked itself.
  const root2 = fresh();
  fs.mkdirSync(path.join(root2, "memory", "handoffs"));
  fs.symlinkSync(out, path.join(root2, "memory", "handoffs", A));
  assert.deepEqual(forgetProject(root2, A).removed, ["handoffs"]);
  assert.equal(fs.readFileSync(path.join(out, A, "keep.txt"), "utf8"), "keep");
});

test("purge removes every store and then the key; the settings only when asked", () => {
  const root = fresh();
  fullRun(root);
  putSettings(root);
  const r = purgeAll(root);
  assert.deepEqual(r.removed.sort(), PACK_STORES.map((s) => s.id).sort());
  assert.deepEqual([r.failed, r.keyRemoved, r.keyKept], [[], true, null]);
  assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["pack-settings.json"], "only the settings are left in memory/");
  assert.ok(fs.existsSync(path.join(root, "memory", "pack-settings.json")), "settings are the user's switches: a purge keeps them by default");
  purgeAll(root, { settings: true });
  assert.equal(fs.existsSync(path.join(root, "memory", "pack-settings.json")), false);
  assert.equal(fs.existsSync(path.join(root, "hooks", "pack-settings-epoch.json")), false);
  assert.equal(recordsRemain(root), false);
  // key: false keeps the key even when nothing is left.
  const r2 = fresh();
  fullRun(r2);
  assert.deepEqual(purgeAll(r2, { key: false }).keyKept, "not asked");
  assert.ok(fs.existsSync(agentKeyPath(r2)));
});

test("purge never deletes the key while a record could not be removed", () => {
  const root = fresh();
  fullRun(root);
  const key = readAgentKey(root);
  // A remover that cannot remove the handoffs store (a busy file, a read-only folder).
  const rm = (p, o) => {
    if (p.endsWith(path.join("memory", "handoffs"))) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
    fs.rmSync(p, o);
  };
  const r = purgeAll(root, { rm });
  assert.deepEqual(r.failed, ["handoffs"]);
  assert.equal(r.keyRemoved, false);
  assert.equal(r.keyKept, "records remain");
  assert.equal(readAgentKey(root), key, "the key is still there");
  assert.equal(readRecord(root, "handoffs", A, "r1").p, A, "and the record it seals still verifies");
  // Once the record can go, the key goes with it.
  const again = purgeAll(root);
  assert.deepEqual([again.failed, again.keyRemoved], [[], true]);
});

test("purge removes a link in a store's place without following it", POSIX, () => {
  const root = fresh();
  const out = path.join(TMP, "purge-out");
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, "keep.txt"), "keep");
  fs.symlinkSync(out, path.join(root, "memory", "map"));
  const r = purgeAll(root);
  assert.deepEqual(r.removed, ["map"]);
  assert.equal(fs.readFileSync(path.join(out, "keep.txt"), "utf8"), "keep");
  assert.equal(fs.existsSync(path.join(root, "memory", "map")), false);
});

test("key lifecycle: a swapped or missing key reads as \"integrity failed, key changed\"; nothing is deleted by finding out", () => {
  const root = fresh();
  assert.deepEqual(storeIntegrity(root), { ok: true, status: "empty", total: 0, failed: 0, keyPresent: false });
  fullRun(root);
  const total = Object.keys(RECORD_STORES).length * 2;
  assert.deepEqual(storeIntegrity(root), { ok: true, status: "ok", total, failed: 0, keyPresent: true });
  const key = readAgentKey(root);
  // The key file replaced by another well-formed key: nothing verifies any more.
  fs.writeFileSync(agentKeyPath(root), "f".repeat(64), { mode: 0o600 });
  const swapped = storeIntegrity(root);
  assert.equal(swapped.ok, false);
  assert.equal(swapped.status, "integrity-failed");
  assert.equal(swapped.message, "integrity failed, key changed");
  assert.deepEqual([swapped.total, swapped.failed, swapped.keyPresent], [total, total, true]);
  for (const store of Object.keys(RECORD_STORES)) {
    assert.equal(readRecord(root, store, A, "r1"), null, `${store} reads as absent under the other key`);
    assert.equal(readRecordChecked(root, store, A, "r1").reason, "bad-seal");
  }
  // The key removed.
  fs.rmSync(agentKeyPath(root));
  const gone = storeIntegrity(root);
  assert.deepEqual([gone.ok, gone.status, gone.message, gone.keyPresent], [false, "integrity-failed", "integrity failed, key changed", false]);
  assert.equal(fs.existsSync(agentKeyPath(root)), false, "finding out makes no key");
  // The old key back: everything verifies again (the records were never touched).
  fs.writeFileSync(agentKeyPath(root), key, { mode: 0o600 });
  assert.equal(storeIntegrity(root).ok, true);
});

test("key lifecycle: one altered record is a partial failure, not a key change", () => {
  const root = fresh();
  fullRun(root);
  const f = path.join(root, "memory", "plans", A, "r1.json");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace('"p":"prj_aaa"', '"p":"prj_zzz"'));
  const r = storeIntegrity(root);
  assert.equal(r.ok, false);
  assert.equal(r.status, "partial");
  assert.equal(r.failed, 1);
  assert.match(r.message, /^1 of \d+ records failed verification$/);
});

test("key lifecycle: after a key change, forget keeps the key; only a purge of everything replaces it", () => {
  const root = fresh();
  fullRun(root);
  fs.writeFileSync(agentKeyPath(root), "e".repeat(64), { mode: 0o600 });
  assert.equal(storeIntegrity(root).status, "integrity-failed");
  forgetProject(root, A);
  assert.equal(readAgentKey(root), "e".repeat(64), "forget never touches the key");
  assert.equal(storeIntegrity(root).status, "integrity-failed", "B's records still can't be verified");
  purgeAll(root);
  assert.equal(fs.existsSync(agentKeyPath(root)), false);
  assert.equal(storeIntegrity(root).status, "empty");
  // A fresh start works with a new key.
  writeRecord(root, "plans", A, "new", { t: 1 });
  assert.notEqual(readAgentKey(root), "e".repeat(64));
  assert.equal(storeIntegrity(root).ok, true);
  assert.deepEqual(listRecords(root, "plans", A), ["new"]);
});

test("F4: with memory/ a link, forget and purge delete nothing outside the root and report the stores as failed", POSIX, () => {
  const out = path.join(TMP, "f4-out");
  for (const store of Object.keys(RECORD_STORES)) fs.mkdirSync(path.join(out, store, A), { recursive: true });
  for (const store of Object.keys(RECORD_STORES)) fs.writeFileSync(path.join(out, store, A, "keep.json"), "keep");
  fs.writeFileSync(path.join(out, "pack-agent.key"), "k".repeat(64));
  const root = fresh();
  fs.rmSync(path.join(root, "memory"), { recursive: true });
  fs.symlinkSync(out, path.join(root, "memory"));
  const f = forgetProject(root, A);
  assert.deepEqual([f.removed, f.failed.sort()], [[], Object.keys(RECORD_STORES).sort()]);
  const p = purgeAll(root, { settings: true });
  assert.deepEqual(p.removed, []);
  assert.deepEqual([p.failed.sort(), p.keyRemoved, p.keyKept], [Object.keys(RECORD_STORES).sort(), false, "records remain"]);
  for (const store of Object.keys(RECORD_STORES)) assert.equal(fs.readFileSync(path.join(out, store, A, "keep.json"), "utf8"), "keep", store);
  assert.equal(fs.readFileSync(path.join(out, "pack-agent.key"), "utf8"), "k".repeat(64));
  assert.equal(recordsRemain(root), true);
});

test("F4: a link above one store (the store folder, or hooks/ for the epoch) is not followed either", POSIX, () => {
  const out = path.join(TMP, "f4-out2");
  fs.mkdirSync(path.join(out, A), { recursive: true });
  fs.writeFileSync(path.join(out, A, "keep.json"), "keep");
  const root = fresh();
  fs.symlinkSync(out, path.join(root, "memory", "plans"));
  assert.deepEqual(forgetProject(root, A).failed, ["plans"]);
  assert.equal(fs.readFileSync(path.join(out, A, "keep.json"), "utf8"), "keep");
  const hooksOut = path.join(TMP, "f4-hooks");
  fs.mkdirSync(hooksOut);
  fs.writeFileSync(path.join(hooksOut, "pack-settings-epoch.json"), "keep");
  fs.symlinkSync(hooksOut, path.join(root, "hooks"));
  purgeAll(root, { settings: true });
  assert.equal(fs.readFileSync(path.join(hooksOut, "pack-settings-epoch.json"), "utf8"), "keep", "hooks/ is walked too before the epoch is removed");
});
