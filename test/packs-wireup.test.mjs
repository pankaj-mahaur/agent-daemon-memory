// packs-2 P0.3: the packs' store list (packs/stores.mjs) is wired into the real export, forget, purge and uninstall code paths, and one
// test enumerates them. The pure functions are exercised here on a full-run fixture; the uninstall and `report --purge` flows themselves
// (they need the armed gate stand-ins) are in packs-wireup-flow.test.mjs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOG_STORES, RECORD_STORES, writeRecord } from "../src/packs/store.mjs";
import { PACK_STORES, exportExcluded, forgetProject, forgetProjectKeys, isExportExcluded, purgeAll, storeIntegrity, uninstallLeftovers } from "../src/packs/stores.mjs";
import { PACKS } from "../src/packs/registry.mjs";
import { spawn } from "node:child_process";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pwire-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const MARK = "PACKMARK-4f2a9c";
const A = "prj_aaa";
const B = "prj_bbb";

/** A full run: every record store gets a record for two projects, every log store a month file, plus the key, the settings and their epoch. */
function fullRun() {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  for (const store of Object.keys(RECORD_STORES)) for (const p of [A, B]) writeRecord(root, store, p, "r1", { store, p, text: MARK });
  for (const store of LOG_STORES) {
    for (const p of [A, B]) {
      fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
      fs.writeFileSync(path.join(root, "memory", store, p, "2026-12.jsonl"), `{"t":"${MARK}"}\n`);
    }
  }
  // The user's switches and their epoch, as a settings write leaves them (their content does not matter here).
  fs.mkdirSync(path.join(root, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "pack-settings.json"), "{}");
  fs.writeFileSync(path.join(root, "hooks", "pack-settings-epoch.json"), "{}");
  return root;
}
const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");

/** Every first-level folder under memory/ that code in src/packs names in a path join or a path string: found in the source, not built from the lists. */
function folderNamesInPackCode() {
  const found = new Map();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mjs")) {
        const text = fs.readFileSync(p, "utf8").replace(/^\s*\/\/.*$/gm, "");
        for (const m of text.matchAll(/\[\s*"memory"\s*,\s*"([a-z][a-z0-9-]*)"|["'`]memory\/([a-z][a-z0-9-]*)\b/g)) found.set(m[1] ?? m[2], rel(REPO, p));
      }
    }
  };
  walk(path.join(REPO, "src", "packs"));
  return found;
}

test("a store folder that pack code names is in the list: found by scanning src/packs, and from the packs' own `stores` fields", () => {
  const listed = new Set(PACK_STORES.map((s) => s.id));
  // Not stores: the settings file and the key live beside the stores (and are listed by their own names).
  const NOT_STORES = new Set(["pack-settings", "pack-agent"]);
  const unlisted = [...folderNamesInPackCode()].filter(([name]) => !listed.has(name) && !NOT_STORES.has(name));
  assert.deepEqual(unlisted, [], "pack code names a folder under memory/ that packs/stores.mjs does not list");
  assert.ok([...folderNamesInPackCode()].some(([name]) => listed.has(name)) || listed.size > 0);
  // each pack declares its stores in its index; one that is not in the list fails here (empty until the packs land)
  for (const p of PACKS) for (const id of p.stores ?? []) assert.ok(listed.has(typeof id === "string" ? id : id?.id), `${p.name} declares store ${JSON.stringify(id)}`);
  // and the listed stores are exactly those store.mjs can write
  assert.deepEqual([...listed].sort(), [...Object.keys(RECORD_STORES), ...LOG_STORES].sort());
});

test("footprint: what a full run of the real writer leaves under the root is exactly exportExcluded (and the uninstall report)", () => {
  const root = fullRun();
  const made = [];
  for (const dir of ["memory", "hooks"]) for (const e of fs.readdirSync(path.join(root, dir))) made.push(`${dir}/${e}`);
  assert.deepEqual(made.sort(), [...exportExcluded()].sort(), "every path a full run creates is excluded from export, and every excluded path is created");
  assert.deepEqual([...uninstallLeftovers(root)].sort(), made.sort(), "and the uninstall report names each of them");
  assert.equal(PACK_STORES.length, Object.keys(RECORD_STORES).length + LOG_STORES.length);
});

test("export: the destination of an export may not be a pack store, the key, the settings or anything below them; links do not hide it", () => {
  const root = fullRun();
  for (const r of exportExcluded()) {
    assert.equal(isExportExcluded(root, path.join(root, ...r.split("/"))), true, r);
    assert.equal(isExportExcluded(root, path.join(root, ...r.split("/"), "new.db")), true, `${r}/new.db`);
    assert.equal(isExportExcluded(root, r), true, `${r} (relative to the root)`);
  }
  // a name that merely starts with two dots is a name inside the store
  assert.equal(isExportExcluded(root, "memory/plans/..x.db"), true, "memory/plans/..x.db");
  assert.equal(isExportExcluded(root, "memory/plans/..hidden/copy.db"), true);
  for (const ok of ["episodic.db", "memory/wrapup.key", "memory/activeContext.md", "hooks/log.txt", "memory/plansx", "../elsewhere/copy.db"]) assert.equal(isExportExcluded(root, ok), false, ok);
  assert.equal(isExportExcluded(root, path.join(TMP, "somewhere", "copy.db")), false);
  // a path that goes through `..` into a store
  assert.equal(isExportExcluded(root, path.join(root, "memory", "..", "memory", "plans", "x")), true);
  // a link that points into a store
  if (process.platform !== "win32") {
    const link = path.join(TMP, `link-${n}`);
    fs.symlinkSync(path.join(root, "memory", "plans"), link);
    assert.equal(isExportExcluded(root, path.join(link, "copy.db")), true, "through a link into plans/");
  }
});

test("export: exportStore refuses such a destination and writes nothing; an export elsewhere carries none of the packs' data", async () => {
  const { open } = await import("../src/memory/sqlite.mjs");
  const { exportStore } = await import("../src/memory/portability.mjs");
  const root = fullRun();
  const dbPath = path.join(root, "episodic.db");
  const store = await open({ dbPath, prefer: "node:sqlite" });
  store.close();
  for (const r of exportExcluded()) {
    const dest = path.join(root, ...r.split("/"), "copy.db");
    await assert.rejects(exportStore(dbPath, { dest }), (e) => e.code === "EXPORT_EXCLUDED" && /where the packs keep their data/.test(e.message), r);
    assert.ok(!fs.existsSync(dest));
  }
  // the key file and the settings themselves are not overwritten either
  const key = path.join(root, "memory", "pack-agent.key");
  const before = fs.readFileSync(key);
  await assert.rejects(exportStore(dbPath, { dest: key }), (e) => e.code === "EXPORT_EXCLUDED");
  assert.deepEqual(fs.readFileSync(key), before);
  const out = path.join(TMP, `out-${n}`, "copy.db");
  const r = await exportStore(dbPath, { dest: out });
  assert.equal(r.dest, out);
  const bytes = fs.readFileSync(out).toString("latin1");
  assert.ok(!bytes.includes(MARK), "no record of any pack travels in an export");
  assert.ok(!bytes.includes("pack-agent"), "nor does a reference to the key");
});

test("forget: one project, under each key it is known by, in every store; the other project, the key and the settings stay", () => {
  const root = fullRun();
  const r = forgetProjectKeys(root, [A, "slug-not-there", "../escape", "a/b", 7, null, A]);
  assert.deepEqual(r.failed, []);
  assert.deepEqual([...r.removed].sort(), PACK_STORES.map((s) => s.id).sort(), "every store had a folder for it");
  for (const s of PACK_STORES) {
    assert.ok(!fs.existsSync(path.join(root, s.rel, A)), `${s.id}: forgotten`);
    assert.ok(fs.existsSync(path.join(root, s.rel, B)), `${s.id}: the other project stays`);
  }
  assert.ok(fs.existsSync(path.join(root, "memory", "pack-agent.key")) && fs.existsSync(path.join(root, "memory", "pack-settings.json")) && fs.existsSync(path.join(root, "hooks", "pack-settings-epoch.json")));
  assert.deepEqual(forgetProjectKeys(root, []), { removed: [], failed: [], reasons: {} });
  assert.deepEqual(forgetProjectKeys(root, "nope"), { removed: [], failed: [], reasons: {} });
  // two keys, one project: both go
  const two = fullRun();
  fs.cpSync(path.join(two, "memory", "plans", A), path.join(two, "memory", "plans", "my-slug"), { recursive: true });
  const t = forgetProjectKeys(two, ["my-slug", A]);
  assert.ok(!fs.existsSync(path.join(two, "memory", "plans", "my-slug")) && !fs.existsSync(path.join(two, "memory", "plans", A)));
  assert.ok(t.removed.includes("plans"));
});

test("purge: every store, then the key with the records, and the settings; nothing outside the list", () => {
  const root = fullRun();
  fs.writeFileSync(path.join(root, "memory", "wrapup.key"), "k");
  fs.writeFileSync(path.join(root, "episodic.db"), "db");
  const r = purgeAll(root, { key: true, settings: true });
  assert.deepEqual(r.failed, []);
  assert.equal(r.keyRemoved, true);
  assert.deepEqual(uninstallLeftovers(root), []);
  assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["wrapup.key"], "the wrap-up key is not the packs'");
  assert.deepEqual(fs.readdirSync(path.join(root, "hooks")), []);
  assert.ok(fs.existsSync(path.join(root, "episodic.db")));
});

test("the real code paths use the list: install.mjs (uninstall report and --purge-data), report-purge.mjs (forget), portability.mjs and learnings-cli.mjs (export)", () => {
  const src = (f) => fs.readFileSync(path.join(REPO, f), "utf8");
  const install = src("src/memory-install/install.mjs");
  assert.match(install, /import \{[^}]*\buninstallLeftovers\b[^}]*\} from "\.\.\/packs\/stores\.mjs"/);
  assert.match(install, /uninstallLeftovers\(ctx\.root\)/, "the uninstall report");
  assert.match(install, /purgeAll\(ctx\.root, \{ key: true, settings: true \}\)/, "--purge-data");
  assert.match(src("src/memory/report-purge.mjs"), /forgetProjectKeys\(root \?\? adRoot\(\), keys\)/, "report --purge");
  assert.match(src("src/memory/portability.mjs"), /isExportExcluded\(/, "exportStore");
  assert.match(src("src/memory/learnings-cli.mjs"), /isExportExcluded\(/, "learnings export");
  // and nothing else in src deletes or lists the packs' paths by name: one list
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mjs") && /["'`]memory\/(?:plans|handoffs|map|skill-evals|skill-usage)\b|pack-agent\.key/.test(fs.readFileSync(p, "utf8"))) hits.push(rel(REPO, p));
    }
  };
  walk(path.join(REPO, "src"));
  assert.deepEqual(hits.filter((f) => !["src/packs/stores.mjs", "src/packs/store.mjs", "src/security/agent-seal.mjs", "src/hooks/self-protect-state.mjs", "src/hooks/self-protect.mjs", "src/hooks/self-protect-words.mjs", "src/security/read-or-create.mjs"].includes(f)), [], "a path of the packs named outside the list");
});

test("export: a dangling link into a store is judged by where it points", () => {
  if (process.platform === "win32") return;
  const root = fullRun();
  const link = path.join(TMP, `dangling-${n}.db`);
  fs.symlinkSync(path.join(root, "memory", "plans", "not-yet", "copy.db"), link);
  assert.equal(isExportExcluded(root, link), true, "a link to a file not made yet inside plans/");
  const ok = path.join(TMP, `fine-${n}.db`);
  fs.symlinkSync(path.join(TMP, "elsewhere", "copy.db"), ok);
  assert.equal(isExportExcluded(root, ok), false);
});

test("export: exportStore never writes through a link, dangling or not", async () => {
  if (process.platform === "win32") return;
  const { open } = await import("../src/memory/sqlite.mjs");
  const { exportStore } = await import("../src/memory/portability.mjs");
  const root = fullRun();
  const dbPath = path.join(root, "episodic.db");
  (await open({ dbPath, prefer: "node:sqlite" })).close();
  const target = path.join(TMP, `target-${n}.db`);
  const link = path.join(TMP, `link-${n}.db`);
  fs.symlinkSync(target, link);
  await assert.rejects(exportStore(dbPath, { dest: link }), (e) => e.code === "EXPORT_BAD_DEST" || e.code === "EXPORT_DEST_EXISTS");
  assert.ok(!fs.existsSync(target));
});

test("forget: only the exact folder name goes (a name that differs only in case is another project on a case-insensitive file system)", () => {
  const root = fullRun();
  const other = "PRJ_AAA";
  assert.deepEqual(forgetProject(root, other).removed, [], "no folder is named exactly PRJ_AAA");
  for (const s of PACK_STORES) assert.ok(fs.existsSync(path.join(root, s.rel, A)), s.id);
});

test("purge: a record written while the purge checks and deletes the key is not left without its key (the writers' key lock)", async () => {
  const root = fullRun();
  fs.rmSync(path.join(root, "memory", "plans"), { recursive: true });
  for (const s of PACK_STORES) fs.rmSync(path.join(root, s.rel), { recursive: true, force: true });
  assert.equal(storeIntegrity(root).status, "empty");
  const script = `import { writeRecord } from ${JSON.stringify(new URL("../src/packs/store.mjs", import.meta.url).href)};
    writeRecord(process.argv[1], "plans", "prj_late", "late", { id: "late" });`;
  let child = null;
  let exited = null;
  const r = purgeAll(root, {
    key: true,
    beforeKeyDelete: () => {
      // A writer starts while the purge holds the lock after its check; it must wait, not seal with the key that is about to go.
      child = spawn(process.execPath, ["--input-type=module", "-e", script, root], { stdio: "ignore" });
      exited = new Promise((res) => child.on("exit", res));
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    },
  });
  assert.equal(r.keyRemoved, true);
  assert.equal(await exited, 0);
  const i = storeIntegrity(root);
  assert.deepEqual([i.status, i.total, i.failed], ["ok", 1, 0], "the late record verifies: it was sealed with a new key, not the deleted one");
  assert.ok(!fs.existsSync(path.join(root, "state", "packs", "key.lock")), "the lock is released");
});

test("purge: with records still present the key stays; a held lock keeps the key and says so", () => {
  const root = fullRun();
  const r = purgeAll(root, { key: true, settings: false, rm: () => { throw Object.assign(new Error("busy"), { code: "EBUSY" }); } });
  assert.deepEqual(r.removed, []);
  assert.ok(r.failed.length > 0 && Object.values(r.reasons).every((c) => c === "EBUSY"), JSON.stringify(r.reasons));
  assert.equal(r.keyKept, "records remain");
  assert.ok(fs.existsSync(path.join(root, "memory", "pack-agent.key")));
  const f = forgetProject(root, A, { rm: () => { throw Object.assign(new Error("perm"), { code: "EPERM" }); } });
  assert.ok(f.failed.length && Object.values(f.reasons).every((c) => c === "EPERM"));
});
