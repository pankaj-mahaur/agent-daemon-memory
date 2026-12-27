// packs-2 P0.3: the packs' store list (packs/stores.mjs) is wired into the real export, forget, purge and uninstall code paths, and one
// test enumerates them. The pure functions are exercised here on a full-run fixture; the uninstall and `report --purge` flows themselves
// (they need the armed gate stand-ins) are in packs-wireup-flow.test.mjs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIR_STORES, LOG_STORES, RECORD_STORES, writeRecord } from "../src/packs/store.mjs";
import { claimPackGroup } from "../src/packs/session-group.mjs";
import { readRecordChecked } from "../src/packs/store.mjs";
import { PACK_STORES, exportExcluded, forgetProject, forgetProjectKeys, isExportExcluded, purgeAll, storeIntegrity, uninstallLeftovers } from "../src/packs/stores.mjs";
import { PACKS } from "../src/packs/registry.mjs";
import { spawn, spawnSync } from "node:child_process";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pwire-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const MARK = "PACKMARK-4f2a9c";
const A = "prj_aaa";
const B = "prj_bbb";

/** A full run: every record store gets a record for two projects, every log store a month file and every dir store a file, plus the key, the settings and their epoch. */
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
  for (const store of DIR_STORES) {
    for (const p of [A, B]) {
      fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
      fs.writeFileSync(path.join(root, "memory", store, p, "SKILL.md"), `${MARK}\n`);
    }
  }
  // The user's switches and their epoch, as a settings write leaves them (their content does not matter here).
  fs.mkdirSync(path.join(root, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "pack-settings.json"), "{}");
  fs.writeFileSync(path.join(root, "hooks", "pack-settings-epoch.json"), "{}");
  return root;
}
const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");

// Names the packs may keep under each of the three folders they write in (everything else named in pack code is an unlisted store).
const ALLOWED = {
  memory: new Set([...PACK_STORES.map((x) => x.id), "pack-settings.json", "pack-agent.key"]),
  hooks: new Set(["pack-settings-epoch.json"]),
  state: new Set(["packs"]),
};
/**
 * The names a piece of source puts under memory/, state/ or hooks/: `"memory", "foo"` anywhere (an array, path.join(root, "memory", "foo"),
 * a template), and `memory/foo` or `state/foo` inside any string or template. → [{ top, name }] for the ones not in ALLOWED.
 */
export function unlistedPathNames(source) {
  const text = source.replace(/^\s*\/\/.*$/gm, "");
  const found = [];
  for (const m of text.matchAll(/["'`](memory|state|hooks)["'`]\s*,\s*["'`]([A-Za-z0-9][A-Za-z0-9._-]*)["'`]/g)) found.push({ top: m[1], name: m[2] });
  for (const m of text.matchAll(/(?:^|[\/"'`])(memory|state|hooks)\/([A-Za-z0-9][A-Za-z0-9._-]*)/gm)) found.push({ top: m[1], name: m[2] });
  // (an import path like ../memory/scope.mjs is a source file, not a folder the packs write in)
  return found.filter((f) => !ALLOWED[f.top].has(f.name) && !/\.m?js$/.test(f.name));
}
/** The first folder a pack joins onto the ad root (path.join(root, "x", ...), walkInside(root, ["x", ...])) when it is not one of the three the packs use. */
export function unlistedRootFolders(source) {
  const text = source.replace(/^\s*\/\/.*$/gm, "");
  const ROOT = String.raw`(?:root|base|adRoot\([^()]*(?:\([^()]*\))?[^()]*\))`;
  const out = [];
  // a name, optionally followed by more path in the same string ("locks/foo")
  const NAME = String.raw`["'\x60]([A-Za-z0-9][A-Za-z0-9._-]*)(?:[\/\\][^"'\x60]*)?["'\x60]`;
  for (const m of text.matchAll(new RegExp(String.raw`(?:join|resolve)\(\s*${ROOT}\s*,\s*${NAME}`, "g"))) out.push(m[1]);
  for (const m of text.matchAll(new RegExp(String.raw`\(\s*root\s*,\s*\[\s*${NAME}`, "g"))) out.push(m[1]);
  // a template: `${root}/locks/foo`, `${adRoot()}/x`
  for (const m of text.matchAll(new RegExp(String.raw`\$\{\s*${ROOT}\s*\}[\/\\]([A-Za-z0-9][A-Za-z0-9._-]*)`, "g"))) out.push(m[1]);
  return out.filter((n) => !["memory", "hooks", "state"].includes(n));
}
const packSources = () => {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mjs")) out.push([rel(REPO, p), fs.readFileSync(p, "utf8")]);
    }
  };
  walk(path.join(REPO, "src", "packs"));
  return out;
};

test("the scan sees every way a pack can name a folder: a join, a template, an array, a state or hooks path; and lets the listed ones pass", () => {
  const flagged = (src) => unlistedPathNames(src).map((f) => `${f.top}/${f.name}`);
  assert.deepEqual(flagged('const d = path.join(root, "memory", "foo");'), ["memory/foo"], "(B) path.join");
  assert.deepEqual(flagged("const d = `${root}/memory/foo/x`;"), ["memory/foo"], "(C) a template string");
  assert.deepEqual(flagged('walkInside(root, ["state", "foo"]);'), ["state/foo"], "(D) a state folder, array form");
  assert.deepEqual(flagged('const d = path.join(root, "state/foo");'), ["state/foo"], "(D) a state path in one string");
  assert.deepEqual(flagged('writeTextInside(root, ["hooks", "other.json"], x);'), ["hooks/other.json"]);
  assert.deepEqual(flagged("// path.join(root, \"memory\", \"foo\")\nconst x = 1;"), [], "a comment is not code");
  assert.deepEqual(flagged('walkInside(root, ["memory", "plans", key]); const k = "memory/pack-agent.key"; walkInside(root, ["state", "packs"]);'), []);
  assert.deepEqual(flagged('["memory", "skill-usage"]'), []);
});

test("a store folder that pack code names is in the list: found by scanning src/packs, and from the packs' own `stores` fields", () => {
  const listed = new Set(PACK_STORES.map((x) => x.id));
  const unlisted = packSources().flatMap(([file, text]) => unlistedPathNames(text).map((f) => `${file}: ${f.top}/${f.name}`));
  assert.deepEqual(unlisted, [], "pack code names a place under memory/, state/ or hooks/ that packs/stores.mjs does not list");
  // each pack declares its stores in its index; one that is not in the list fails here (empty until the packs land)
  for (const p of PACKS) for (const id of p.stores ?? []) assert.ok(listed.has(typeof id === "string" ? id : id?.id), `${p.name} declares store ${JSON.stringify(id)}`);
  // and the listed stores are exactly those store.mjs names
  assert.deepEqual([...listed].sort(), [...Object.keys(RECORD_STORES), ...LOG_STORES, ...DIR_STORES].sort());
});

test("a full run leaves nothing under the root that the list does not cover (found on disk, not built from the lists)", async () => {
  const root = fullRun();
  await claimPackGroup({ sessionId: "s-footprint", source: "startup", root });
  const stray = [];
  const walk = (d, top) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (top) walk(p, false); // memory/, hooks/ and state/ are only the folders the packs write in
      else if (!isExportExcluded(root, p)) stray.push(rel(root, p));
      else if (e.isDirectory()) walk(p, false);
    }
  };
  walk(root, true);
  assert.deepEqual(stray, [], "an entry under the root that is not a listed pack path");
  assert.ok(fs.existsSync(path.join(root, "state", "packs")), "the run made the state folder (the session-start marker), and it is listed");
});

test("footprint: what a full run of the real writers leaves under the root is exactly exportExcluded (and the uninstall report)", async () => {
  const root = fullRun();
  await claimPackGroup({ sessionId: "s-footprint", source: "startup", root }); // the session-start marker: the state the packs write
  const made = [];
  for (const dir of ["memory", "hooks", "state"]) for (const e of fs.readdirSync(path.join(root, dir))) made.push(`${dir}/${e}`);
  assert.deepEqual(made.sort(), [...exportExcluded()].sort(), "every path a full run creates is excluded from export, and every excluded path is created");
  assert.deepEqual([...uninstallLeftovers(root)].sort(), made.sort(), "and the uninstall report names each of them");
  assert.equal(PACK_STORES.length, Object.keys(RECORD_STORES).length + LOG_STORES.length + DIR_STORES.length);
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

// ---- the writer checks its record against the current key; purge needs no lock ----

const WRITER = (href) => `import { writeRecord } from ${JSON.stringify(href)};
  writeRecord(process.argv[1], "plans", "prj_late", "late", { id: "late" });`;
const storeHref = new URL("../src/packs/store.mjs", import.meta.url).href;
/** Run a writer in a child process and wait for it (a timeout kills it: nothing in this harness waits for ever). */
const runWriter = (root) => spawnSync(process.execPath, ["--input-type=module", "-e", WRITER(storeHref), root], { stdio: "ignore", timeout: 30_000 });

test("purge alone leaves no key and no record, and no state", () => {
  const root = fullRun();
  const r = purgeAll(root, { key: true, settings: true });
  assert.equal(r.keyRemoved, true);
  assert.deepEqual(uninstallLeftovers(root), []);
  assert.ok(!fs.existsSync(path.join(root, "memory", "pack-agent.key")));
});

test("a slow purge and a writer: a child writes while the purge is paused between its record check and the key delete; afterwards every record verifies", () => {
  const root = fullRun();
  for (const store of PACK_STORES) fs.rmSync(path.join(root, store.rel), { recursive: true, force: true });
  assert.equal(storeIntegrity(root).status, "empty");
  const r = purgeAll(root, {
    key: true,
    beforeKeyDelete: () => {
      const c = runWriter(root); // the key still exists: this record is sealed with it, verifies, and is about to lose it
      assert.equal(c.status, 0);
      assert.equal(storeIntegrity(root).status, "ok");
    },
  });
  assert.equal(r.keyRemoved, true);
  const i = storeIntegrity(root);
  assert.ok(i.ok, `every record verifies (or none is left): ${JSON.stringify(i)}`);
  assert.ok(!fs.existsSync(path.join(root, "memory", "pack-agent.key")) || i.status !== "integrity-failed");
});

test("a writer after the key is gone seals with a new key and verifies (the purge is paused after its key delete)", () => {
  const root = fullRun();
  for (const store of PACK_STORES) fs.rmSync(path.join(root, store.rel), { recursive: true, force: true });
  purgeAll(root, { key: true, afterKeyDelete: () => assert.equal(runWriter(root).status, 0) });
  const i = storeIntegrity(root);
  assert.ok(i.ok, JSON.stringify(i));
});

test("the writer's re-seal runs at most once; a record that still fails is left, and reads as integrity failed", () => {
  const root = fullRun();
  const key = path.join(root, "memory", "pack-agent.key");
  const calls = [];
  // The key goes after the first write (as a purge would delete it): the record is read back, sealed again with a new key, and verifies.
  writeRecord(root, "plans", "prj_one", "r1", { id: "one" }, { afterWrite: (n) => { calls.push(n); if (n === 1) fs.rmSync(key); } });
  assert.deepEqual(calls, [1, 2], "one re-seal");
  assert.equal(readRecordChecked(root, "plans", "prj_one", "r1").ok, true);
  // The key goes after every write: the record is sealed twice at most, then left.
  const again = [];
  writeRecord(root, "plans", "prj_two", "r2", { id: "two" }, { afterWrite: (n) => { again.push(n); fs.rmSync(key, { force: true }); } });
  assert.deepEqual(again, [1, 2], "never a third seal");
  assert.equal(readRecordChecked(root, "plans", "prj_two", "r2").ok, false, "left as it is: integrity failed");
  assert.match(fs.readFileSync(path.join(root, "hooks", "hook.log"), "utf8"), /packs a plans record did not verify after it was sealed again/, "and logged");
});

test("scan: a new top-level folder joined onto the root in pack code is flagged unless it is memory, state or hooks", () => {
  const flagged = (src) => unlistedRootFolders(src);
  assert.deepEqual(flagged('const d = path.join(root, "plans-cache", "x");'), ["plans-cache"]);
  assert.deepEqual(flagged('const d = path.join(adRoot({ env }), "newstuff");'), ["newstuff"]);
  assert.deepEqual(flagged("const d = path.join(root, `cache`);"), ["cache"]);
  assert.deepEqual(flagged("const f = `${root}/locks/foo`;"), ["locks"], "a template onto the root");
  assert.deepEqual(flagged("const f = `${adRoot({ env })}/locks/foo`;"), ["locks"]);
  assert.deepEqual(flagged('const f = path.join(root, "locks/foo");'), ["locks"], "a first segment inside one string");
  assert.deepEqual(flagged("const f = `${root}/memory/plans`; const g = `${root}/state/packs/x`;"), []);
  assert.deepEqual(flagged('walkInside(root, ["cache", "x"]);'), ["cache"]);
  assert.deepEqual(flagged('const d = path.join(root, "memory", "plans"); walkInside(root, ["state", "packs"]); path.join(adRoot({ env }), "hooks", "x");'), []);
  assert.deepEqual(packSources().flatMap(([file, text]) => unlistedRootFolders(text).map((f) => `${file}: ${f}`)), [], "pack code joins a folder onto the root that is not memory, state or hooks");
});

test("purge: when the second removal fails, the key is gone and the result says how many records remain", () => {
  const root = fullRun();
  // a record sealed with the old key, kept aside; then every store is emptied (the first removal succeeded)
  writeRecord(root, "plans", "prj_late", "late", { id: "late" });
  const sealedOld = fs.readFileSync(path.join(root, "memory", "plans", "prj_late", "late.json"), "utf8");
  for (const s of PACK_STORES) fs.rmSync(path.join(root, s.rel), { recursive: true, force: true });
  let late = false;
  const r = purgeAll(root, {
    key: true,
    // a writer that read the old key lands its record after the key is gone, and removing it then fails
    afterKeyDelete: () => {
      fs.mkdirSync(path.join(root, "memory", "plans", "prj_late"), { recursive: true });
      fs.writeFileSync(path.join(root, "memory", "plans", "prj_late", "late.json"), sealedOld);
      late = true;
    },
    rm: (p, o) => { if (late) throw Object.assign(new Error("busy"), { code: "EBUSY" }); return fs.rmSync(p, o); },
  });
  assert.equal(r.keyRemoved, true);
  assert.equal(r.keyKept, "key gone, records remain");
  assert.equal(r.recordsLeft, 1);
  assert.ok(r.failed.includes("plans") && r.reasons.plans === "EBUSY");
  assert.equal(storeIntegrity(root).status, "integrity-failed", "doctor shows it as integrity failed");
  // a later purge removes it
  const again = purgeAll(root, { key: true, settings: true });
  assert.deepEqual(again.failed, []);
  assert.deepEqual(uninstallLeftovers(root), []);
});
