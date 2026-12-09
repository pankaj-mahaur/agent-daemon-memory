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
import { PACK_STORES, exportExcluded, forgetProjectKeys, isExportExcluded, purgeAll, uninstallLeftovers } from "../src/packs/stores.mjs";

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

test("the list is the whole footprint: what a full run leaves under the root is exactly exportExcluded (and the uninstall report)", () => {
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
  assert.deepEqual(forgetProjectKeys(root, []), { removed: [], failed: [] });
  assert.deepEqual(forgetProjectKeys(root, "nope"), { removed: [], failed: [] });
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
