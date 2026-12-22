// The catalog's places under the ad root are pack stores like the rest: the base copies, pending
// merges and outbox hold copies of the user's own edited skills, so export leaves them out and
// forget, purge and the uninstall report cover them, for a project and for the user scope.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIR_STORES, LOG_STORES } from "../src/packs/store.mjs";
import { PACK_STORES, exportExcluded, forgetProject, isExportExcluded, purgeAll, storeIntegrity, uninstallLeftovers } from "../src/packs/stores.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-cat-stores-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const STORES = ["catalog-usage", "catalog-base", "catalog-pending", "catalog-outbox"];
const KEYS = ["prj_orchard", "prj_meadow", "user-scope"];
let n = 0;
/** Every catalog store holding a file for two projects and the user scope, and the two projects' cached facts. */
function seeded() {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  const put = (file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "mine\n");
  };
  for (const store of STORES) for (const key of KEYS) put(path.join(root, "memory", store, key, "orchard-check@1.0.0", "SKILL.md"));
  for (const key of KEYS.slice(0, 2)) for (const name of [`${key}.json`, `${key}.profile.json`]) put(path.join(root, "state", "packs", "catalog", name));
  return root;
}
const at = (root, ...p) => fs.existsSync(path.join(root, ...p));

test("usage is a log store, the three copy folders are dir stores, all of the catalog pack", () => {
  assert.ok(LOG_STORES.includes("catalog-usage"));
  assert.deepEqual([...DIR_STORES], ["catalog-base", "catalog-pending", "catalog-outbox"]);
  assert.ok(Object.isFrozen(DIR_STORES));
  for (const id of STORES) {
    const store = PACK_STORES.find((s) => s.id === id);
    assert.deepEqual(store, { id, kind: id === "catalog-usage" ? "log" : "dir", pack: "catalog", rel: `memory/${id}` });
  }
  assert.ok(!PACK_STORES.some((s) => s.id.startsWith("catalog-") && !STORES.includes(s.id)));
});

test("export leaves out every catalog store and the facts cache; the uninstall report names them", () => {
  const root = seeded();
  for (const store of STORES) {
    assert.ok(exportExcluded().includes(`memory/${store}`), store);
    for (const key of KEYS) assert.ok(isExportExcluded(root, path.join("memory", store, key, "x.md")), `${store}/${key}`);
    assert.ok(uninstallLeftovers(root).includes(`memory/${store}`), store);
  }
  assert.ok(isExportExcluded(root, path.join("state", "packs", "catalog", "prj_orchard.json")));
  assert.equal(storeIntegrity(root).status, "empty", "copies are not sealed records");
});

test("forget removes one project's copies and cached facts; the other project and the user scope stay", () => {
  const root = seeded();
  const r = forgetProject(root, "prj_orchard");
  assert.deepEqual(r.failed, []);
  for (const store of STORES) {
    assert.ok(r.removed.includes(store), store);
    assert.deepEqual(KEYS.map((k) => at(root, "memory", store, k)), [false, true, true], store);
  }
  assert.ok(r.removed.includes("catalog-facts"));
  assert.deepEqual(fs.readdirSync(path.join(root, "state", "packs", "catalog")).sort(), ["prj_meadow.json", "prj_meadow.profile.json"]);
  // The user scope is a key like a project's.
  assert.deepEqual(forgetProject(root, "user-scope").removed.sort(), [...STORES].sort());
  for (const store of STORES) assert.deepEqual(KEYS.map((k) => at(root, "memory", store, k)), [false, true, false], store);
});

test("forget never follows a link out of the facts cache", { skip: process.platform === "win32" }, () => {
  const root = seeded();
  const out = path.join(TMP, "outside");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "prj_orchard.json"), "keep");
  fs.rmSync(path.join(root, "state", "packs", "catalog"), { recursive: true });
  fs.symlinkSync(out, path.join(root, "state", "packs", "catalog"));
  assert.ok(forgetProject(root, "prj_orchard").failed.includes("catalog-facts"));
  purgeAll(root, { key: false });
  assert.equal(fs.readFileSync(path.join(out, "prj_orchard.json"), "utf8"), "keep");
});

test("purge removes every catalog store and the facts cache, with the key or without", () => {
  for (const key of [true, false]) {
    const root = seeded();
    const r = purgeAll(root, { key });
    assert.deepEqual(r.failed, []);
    for (const store of STORES) assert.equal(at(root, "memory", store), false, store);
    assert.equal(at(root, "state", "packs", "catalog"), false, `key: ${key}`);
  }
});

// (The uninstall flow tests of the packs need terminal stand-ins; an unconfirmed purge shows the prompt and the report without them.)
test("uninstall names the catalog's copies and its record in the purge prompt and in what it leaves", async () => {
  const home = fs.mkdtempSync(path.join(TMP, "home-"));
  const root = path.join(home, ".agent-daemon");
  for (const store of STORES) {
    fs.mkdirSync(path.join(root, "memory", store, "user-scope"), { recursive: true });
    fs.writeFileSync(path.join(root, "memory", store, "user-scope", "x.md"), "mine\n");
  }
  fs.writeFileSync(path.join(root, "memory", "ledger-catalog.json"), '{"schemaVersion":2,"items":[]}\n');
  const { makeContext, uninstall } = await import("../src/memory-install/install.mjs");
  const env = { HOME: home, USERPROFILE: home, AD_ROOT: root, CLAUDE_CONFIG_DIR: path.join(home, "cfg"), CODEX_HOME: path.join(home, "cfg2"), PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const asked = [];
  const ctx = makeContext({ env, home, root, platform: "linux", resolve: () => null, out: (l) => lines.push(String(l)), ask: async (q) => (asked.push(String(q)), "no"), isTTY: () => true, lockWaitMs: 50 });
  await uninstall({ ctx, hosts: [], purgeData: true });
  const text = lines.join("\n");
  assert.match(asked.join("\n"), /the catalog's copies of installed items/, text);
  for (const store of ["catalog-base", "catalog-pending", "catalog-outbox"]) assert.match(text, new RegExp(`${store}[^\\n]*the catalog pack's copies`), store);
  assert.match(text, /catalog-usage[^\n]*the catalog pack's log/);
  assert.match(text, /ledger-catalog\.json[^\n]*the record of the installed catalog items/);
  assert.ok(at(root, "memory", "catalog-base", "user-scope", "x.md"), "not confirmed: kept");
});

const row = (scope, key, name) => ({ id: `${scope}-${key}-${name}`, host: "claude-code", kind: "catalog-item", file: scope === "user" ? `/home/x/skills/${name}` : null, locator: { scope, key, area: "skills", name }, value: { id: name, version: 1, sha: "0".repeat(12) } });
const ledgerAt = (root) => path.join(root, "memory", "ledger-catalog.json");
const writeRows = (root, rows) => fs.writeFileSync(ledgerAt(root), JSON.stringify({ schemaVersion: 2, items: rows }));
const readRows = (root) => JSON.parse(fs.readFileSync(ledgerAt(root), "utf8")).items.map((r) => r.id);

test("forget takes one project's rows out of the catalog's record; other projects' and user rows stay", () => {
  const root = seeded();
  const rows = [row("project", "prj_orchard", "a"), row("project", "prj_meadow", "b"), row("user", "user-scope", "c")];
  writeRows(root, rows);
  const r = forgetProject(root, "prj_orchard");
  assert.deepEqual(r.failed, []);
  assert.ok(r.removed.includes("catalog-ledger"));
  assert.deepEqual(readRows(root), [rows[1].id, rows[2].id]);
  assert.equal(forgetProject(root, "prj_orchard").removed.includes("catalog-ledger"), false, "nothing left to take");
  forgetProject(root, "prj_meadow");
  assert.deepEqual(readRows(root), [rows[2].id], "a user row belongs to no project");
});

test("forget says so when it cannot take the rows out, and follows no link", { skip: process.platform === "win32" }, () => {
  const garbled = seeded();
  fs.writeFileSync(ledgerAt(garbled), '{"items":[{"locator":{"key":"prj_orchard"');
  assert.ok(forgetProject(garbled, "prj_orchard").failed.includes("catalog-ledger"));
  assert.ok(fs.existsSync(ledgerAt(garbled)));
  const newer = seeded();
  fs.writeFileSync(ledgerAt(newer), JSON.stringify({ schemaVersion: 3, items: [row("project", "prj_orchard", "a")] }));
  assert.ok(forgetProject(newer, "prj_orchard").failed.includes("catalog-ledger"));
  const linked = seeded();
  const outside = path.join(TMP, `outside-${n}.json`);
  fs.writeFileSync(outside, JSON.stringify({ schemaVersion: 2, items: [row("project", "prj_orchard", "a")] }));
  const before = fs.readFileSync(outside, "utf8");
  fs.symlinkSync(outside, ledgerAt(linked));
  assert.ok(forgetProject(linked, "prj_orchard").failed.includes("catalog-ledger"));
  purgeAll(linked, { key: false });
  assert.equal(fs.existsSync(ledgerAt(linked)), false, "the link itself goes");
  assert.equal(fs.readFileSync(outside, "utf8"), before);
});

test("purge removes the catalog's record and the copies of it that were set aside", () => {
  const root = seeded();
  writeRows(root, [row("project", "prj_orchard", "a"), row("user", "user-scope", "c")]);
  fs.writeFileSync(`${ledgerAt(root)}.bad-2026-01-01T00-00-00-000Z`, "junk");
  fs.writeFileSync(path.join(root, "memory", "ledger.json"), "{}");
  const r = purgeAll(root, { key: false });
  assert.deepEqual(r.failed, []);
  assert.ok(r.removed.includes("catalog-ledger"));
  assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["ledger.json"], "ad's own install record is not the packs'");
});
