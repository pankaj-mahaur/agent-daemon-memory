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
import { withKeyLockDetailed, keyLockProblem } from "../src/packs/store.mjs";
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
  // and the listed stores are exactly those store.mjs can write
  assert.deepEqual([...listed].sort(), [...Object.keys(RECORD_STORES), ...LOG_STORES].sort());
});

test("a full run leaves nothing under the root that the list does not cover (found on disk, not built from the lists)", () => {
  const root = fullRun();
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
  assert.ok(fs.existsSync(path.join(root, "state", "packs")), "the run made the state folder (the key lock), and it is listed");
});

test("footprint: what a full run of the real writer leaves under the root is exactly exportExcluded (and the uninstall report)", () => {
  const root = fullRun();
  const made = [];
  for (const dir of ["memory", "hooks", "state"]) for (const e of fs.readdirSync(path.join(root, dir))) made.push(`${dir}/${e}`);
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
      // (The writers' short wait is lengthened here: the purge holds the lock for 1.5 s on purpose.)
      child = spawn(process.execPath, ["--input-type=module", "-e", script, root], { stdio: "ignore", env: { ...process.env, AD_PACKS_WRITER_LOCK_WAIT_MS: "8000" } });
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

// ---- the key lock ----

const lockFile = (root) => path.join(root, "state", "packs", "key.lock");
const plant = (root, body) => {
  fs.mkdirSync(path.dirname(lockFile(root)), { recursive: true });
  fs.writeFileSync(lockFile(root), typeof body === "string" ? body : JSON.stringify(body));
};
const deadPid = () => {
  const r = spawnSync(process.execPath, ["-e", "0"]);
  return r.pid;
};

test("lock: a dead holder's lock is taken over at once, even when it is fresh; a live holder's is waited for", () => {
  const root = fullRun();
  plant(root, { pid: deadPid(), token: "gone", time: Date.now() });
  const t = Date.now();
  const r = withKeyLockDetailed(root, () => "ran");
  assert.deepEqual([r.ran, r.value, r.reason], [true, "ran", null]);
  assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms: no stall on a crashed holder`);
  assert.ok(!fs.existsSync(lockFile(root)), "released");
  // a live holder (this very process, fresh): a writer waits its short time, then runs anyway; a purge-style caller does not run
  plant(root, { pid: process.pid, token: "live", time: Date.now() });
  const t2 = Date.now();
  assert.equal(withKeyLockDetailed(root, () => "w", { failOpen: true, waitMs: 200 }).ran, true);
  assert.ok(Date.now() - t2 < 1500, "a writer's wait is short");
  const p = withKeyLockDetailed(root, () => "p", { waitMs: 150 });
  assert.deepEqual([p.ran, p.reason], [false, "the key lock was busy"]);
  assert.ok(fs.existsSync(lockFile(root)), "a live holder's lock is never removed");
  // too old is stale whoever the pid is
  plant(root, { pid: process.pid, token: "old", time: 1 });
  const old = (Date.now() - 60_000) / 1000;
  fs.utimesSync(lockFile(root), old, old);
  assert.equal(withKeyLockDetailed(root, () => 1, { waitMs: 150 }).ran, true);
});

test("lock: a folder where the lock goes is never taken over: it blocks fast, is named, the writers still write, and purge keeps the key", () => {
  const root = fullRun();
  fs.rmSync(lockFile(root), { force: true });
  fs.mkdirSync(lockFile(root));
  const t = Date.now();
  const r = withKeyLockDetailed(root, () => 1, { waitMs: 3000 });
  assert.deepEqual([r.ran, r.reason], [false, "state/packs/key.lock is not a plain file"]);
  assert.ok(Date.now() - t < 500, "no 3 s wait for something that will not clear");
  assert.match(keyLockProblem(root), /not a plain file.*remove it by hand/);
  const w = Date.now();
  writeRecord(root, "plans", "prj_zzz", "w1", { id: "w1" });
  assert.ok(Date.now() - w < 1000, "a writer is not stalled");
  for (const store of PACK_STORES) fs.rmSync(path.join(root, store.rel), { recursive: true, force: true });
  const purge = purgeAll(root, { key: true, settings: true });
  assert.equal(purge.keyKept, "locked");
  assert.equal(purge.keyRemoved, false);
  assert.match(purge.lockReason, /not a plain file/);
  assert.ok(fs.existsSync(path.join(root, "memory", "pack-agent.key")), "fails closed: the key stays");
  assert.ok(fs.existsSync(lockFile(root)), "and the lock that blocks is left to be named");
});

test("lock: the holder removes the lock only while its own token is in it", () => {
  const root = fullRun();
  const r = withKeyLockDetailed(root, () => {
    fs.writeFileSync(lockFile(root), JSON.stringify({ pid: process.pid, token: "someone-else", time: Date.now() }));
    return 1;
  });
  assert.equal(r.ran, true);
  assert.equal(JSON.parse(fs.readFileSync(lockFile(root), "utf8")).token, "someone-else", "another holder's lock is left alone");
});

test("lock: two waiters racing a stale lock are never both holders", async () => {
  const root = fullRun();
  plant(root, { pid: deadPid(), token: "gone", time: Date.now() - 20_000 });
  const log = path.join(TMP, `race-${n}.log`);
  const href = new URL("../src/packs/store.mjs", import.meta.url).href;
  const script = `import fs from "node:fs"; import { withKeyLockDetailed } from ${JSON.stringify(href)};
    const [root, log, who] = process.argv.slice(1);
    const r = withKeyLockDetailed(root, () => { fs.appendFileSync(log, who + " in " + Date.now() + "\\n"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); fs.appendFileSync(log, who + " out " + Date.now() + "\\n"); return 1; }, { waitMs: 5000 });
    process.exitCode = r.ran ? 0 : 3;`;
  const run = (who) => new Promise((res) => spawn(process.execPath, ["--input-type=module", "-e", script, root, log, who], { stdio: "ignore" }).on("exit", res));
  const codes = await Promise.all([run("A"), run("B"), run("C")]);
  assert.deepEqual(codes, [0, 0, 0], "every waiter got its turn");
  const ev = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => l.split(" ")).map(([who, what, at]) => ({ who, what, at: Number(at) })).sort((a, b) => a.at - b.at);
  assert.equal(ev.length, 6);
  for (let i = 0; i < ev.length; i += 2) assert.deepEqual([ev[i].what, ev[i + 1].what, ev[i].who === ev[i + 1].who], ["in", "out", true], `one holder at a time: ${JSON.stringify(ev)}`);
});
