// The cleanup half of the key creator (security review of the seal-key race fix): a temp name that can't be removed, a lock that is a folder
// or too old, a never-valid key, and a failed no-link write all end in a usable key and no stuck file. Failures are injected through `fsx`,
// the creator's test-only file-system parameter.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-sealclean-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const SEAL = await import("../src/security/user-seal.mjs");
const AGENT = await import("../src/security/agent-seal.mjs");
const { readOrCreate, newKey, hexOfLength, hexPartialOf, sweepTemps, removeQuiet } = await import("../src/security/read-or-create.mjs");

let n = 0;
function fresh() {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
}
const old = (p, secs = 120) => {
  const t = new Date(Date.now() - secs * 1000);
  fs.utimesSync(p, t, t);
};
const err = (code) => Object.assign(new Error(code), { code });
const names = (root) => fs.readdirSync(path.join(root, "memory")).sort();
const isTmp = (p) => /\.tmp$/.test(String(p));

test("a temp name that can't be removed after the link doesn't fail the create; the next ensureAgentKey clears it and the key is accepted", () => {
  const root = fresh();
  const file = AGENT.agentKeyPath(root);
  // Windows: an AV scan holds the temp name, so its removal keeps failing with EPERM.
  const locked = { ...fs, rmSync: (p, o) => { if (isTmp(p)) throw err("EPERM"); return fs.rmSync(p, o); } };
  const k = readOrCreate(file, newKey, { fsx: locked, valid: hexOfLength(64) });
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.equal(names(root).length, 2, "the key and its stuck second name");
  assert.equal(AGENT.readAgentKey(root), null, "a key with two names is refused by its reader");
  assert.equal(AGENT.ensureAgentKey(root), k, "ensureAgentKey sweeps the linked temp name and accepts the key");
  assert.deepEqual(names(root), ["pack-agent.key"]);
});

test("a temp name left by a crash and older than 30 s is swept; a fresh one (a live creator's) is not; the key is never touched", () => {
  const root = fresh();
  const file = AGENT.agentKeyPath(root);
  const stale = `${file}.4242.deadbeef.tmp`;
  const live = `${file}.4343.cafe0123.tmp`;
  const other = `${file}.notatemp`;
  for (const f of [stale, live, other]) fs.writeFileSync(f, "x");
  old(stale);
  const k = AGENT.ensureAgentKey(root); // (the key is made here: the call that sweeps)
  assert.ok(!fs.existsSync(stale), "the old temp is gone");
  assert.ok(fs.existsSync(live), "a fresh temp is a creator at work: left");
  assert.ok(fs.existsSync(other), "a file that is not named like a temp is left");
  assert.equal(fs.readFileSync(file, "utf8").trim(), k);
});

test("removing a temp name is retried on EBUSY/EPERM/EACCES and then given up quietly", () => {
  const root = fresh();
  const f = path.join(root, "memory", "x.tmp");
  fs.writeFileSync(f, "x");
  let fails = 3;
  const flaky = { ...fs, rmSync: (p, o) => { if (fails-- > 0) throw err("EBUSY"); return fs.rmSync(p, o); } };
  assert.equal(removeQuiet(f, { fsx: flaky }), true);
  assert.ok(!fs.existsSync(f));
  fs.writeFileSync(f, "x");
  const stuck = { ...fs, rmSync: () => { throw err("EPERM"); } };
  assert.equal(removeQuiet(f, { fsx: stuck }), false, "never throws");
  assert.equal(sweepTemps(path.join(root, "memory", "x"), { fsx: stuck, olderMs: -1 }), 0);
});

test("a stale heal lock that is a folder is cleared, and is taken by a rename, not removed in place", () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  fs.writeFileSync(file, "");
  const lock = `${file}.heal`;
  fs.mkdirSync(path.join(lock, "inner"), { recursive: true });
  fs.writeFileSync(path.join(lock, "inner", "f"), "x");
  old(lock);
  const renames = [];
  const spy = { ...fs, renameSync: (a, b) => (renames.push([a, b]), fs.renameSync(a, b)) };
  const k = SEAL.ensureSealKey(root, { fsx: spy });
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.ok(renames.some(([a, b]) => a === lock && /\.heal\.stale\.\d+\.[0-9a-f]{8}$/.test(b)), "the stale lock was renamed to a unique name first");
  assert.deepEqual(names(root), ["wrapup.key"], "no lock, no leftovers");
  assert.equal(fs.readFileSync(file, "utf8").trim(), k);
});

test("a fresh heal lock is left alone: the healer that holds it wins and this caller returns its key", async () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  fs.writeFileSync(file, "");
  const lock = `${file}.heal`;
  fs.writeFileSync(lock, "");
  const want = newKey();
  const child = spawn(process.execPath, ["-e", `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(want)}), 200)`], { stdio: "ignore" });
  assert.equal(SEAL.ensureSealKey(root), want);
  assert.ok(fs.existsSync(lock), "its lock was not taken");
  await new Promise((r) => child.on("close", r));
});

test("an unfinished key (hex, shorter than 64) older than 30 s is healed under the lock, with a copy kept; a fresh one, or a reader that doesn't heal, leaves it", () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  fs.writeFileSync(file, "ab12"); // a no-link writer that died part-way
  assert.throws(() => SEAL.ensureSealKey(root), /isn't readable/, "fresh: left for the caller to refuse");
  assert.equal(fs.readFileSync(file, "utf8"), "ab12");
  old(file);
  assert.equal(readOrCreate(file, newKey, { valid: hexOfLength(64), partial: hexPartialOf(64) }), "ab12", "a caller that doesn't heal never replaces it");
  assert.equal(fs.readFileSync(file, "utf8"), "ab12");
  const k = SEAL.ensureSealKey(root);
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(file, "utf8").trim(), k);
  const backups = names(root).filter((x) => /^wrapup\.key\.invalid\.\d+$/.test(x));
  assert.equal(backups.length, 1, "a copy of what was replaced");
  assert.equal(fs.readFileSync(path.join(root, "memory", backups[0]), "utf8"), "ab12");
  assert.deepEqual(names(root), ["wrapup.key", backups[0]].sort(), "nothing else left (no lock, no temp)");
});

test("a secret written another way is never healed, however old: UPPERCASE hex, a trailing note, 64+ hex characters, anything not hex", () => {
  const secret = newKey();
  for (const content of [secret.toUpperCase(), `${secret}\n# note`, `${secret}00`, "not-a-key-at-all", `${secret.slice(0, 40)} # half`]) {
    const root = fresh();
    const file = SEAL.keyPath(root);
    fs.writeFileSync(file, content);
    old(file, 100000);
    assert.throws(() => SEAL.ensureSealKey(root), /isn't readable/, content.slice(0, 20));
    assert.equal(fs.readFileSync(file, "utf8"), content, "the file is untouched");
    assert.deepEqual(names(root), ["wrapup.key"], "no backup, no lock, no temp");
  }
});

test("if the copy can't be made the unfinished key is left where it is", () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  fs.writeFileSync(file, "ab12");
  old(file);
  const fsx = { ...fs, copyFileSync: () => { throw err("ENOSPC"); } };
  assert.throws(() => SEAL.ensureSealKey(root, { fsx }));
  assert.equal(fs.readFileSync(file, "utf8"), "ab12");
  assert.deepEqual(names(root), ["wrapup.key"]);
});

test("the key backups are covered by the packs' lists: not exported, reported by the uninstall, removed by a purge", async () => {
  const STORES = await import("../src/packs/stores.mjs");
  const root = fresh();
  const mem = path.join(root, "memory");
  const b1 = "wrapup.key.invalid.1700000000000";
  const b2 = "pack-agent.key.invalid.1700000000001";
  for (const b of [b1, b2, "wrapup.key.invalid.notanumber"]) fs.writeFileSync(path.join(mem, b), "ab12");
  assert.deepEqual(STORES.keyBackups(root).sort(), [`memory/${b2}`, `memory/${b1}`].sort());
  assert.equal(STORES.isExportExcluded(root, path.join(mem, b1)), true);
  assert.equal(STORES.isExportExcluded(root, path.join(mem, "wrapup.key.invalid.9")), true, "also one that isn't there yet");
  assert.equal(STORES.isExportExcluded(root, path.join(mem, "wrapup.key.invalid.notanumber")), false);
  assert.ok(STORES.uninstallLeftovers(root).includes(`memory/${b1}`) && STORES.uninstallLeftovers(root).includes(`memory/${b2}`));
  STORES.purgeAll(root, { key: true });
  assert.ok(!fs.existsSync(path.join(mem, b1)) && !fs.existsSync(path.join(mem, b2)), "the purge removed both");
  assert.ok(fs.existsSync(path.join(mem, "wrapup.key.invalid.notanumber")), "and only those");
});

test("ensureAgentKey lists memory/ only when the key is not there yet or has a second name, not on every call", () => {
  const root = fresh();
  const reads = [];
  const spy = { ...fs, readdirSync: (...a) => (reads.push(a[0]), fs.readdirSync(...a)) };
  const k = AGENT.ensureAgentKey(root, { fsx: spy });
  assert.equal(reads.length >= 1, true, "creating the key sweeps once");
  reads.length = 0;
  for (let i = 0; i < 5; i++) assert.equal(AGENT.ensureAgentKey(root, { fsx: spy }), k);
  assert.equal(reads.length, 0, "a healthy key: no folder listing");
  // a second name on the key: swept
  fs.linkSync(AGENT.agentKeyPath(root), `${AGENT.agentKeyPath(root)}.4242.deadbeef.tmp`);
  assert.equal(AGENT.ensureAgentKey(root, { fsx: spy }), k);
  assert.ok(reads.length >= 1);
  assert.deepEqual(names(root), ["pack-agent.key"]);
});

test("a valid key is never healed, however old", () => {
  const root = fresh();
  const k = SEAL.ensureSealKey(root);
  old(SEAL.keyPath(root), 100000);
  assert.equal(SEAL.ensureSealKey(root), k);
});

test("after a failed no-link write the file is removed only if it is still the one this writer made", () => {
  for (const rivalWins of [false, true]) {
    const root = fresh();
    const file = SEAL.keyPath(root);
    const rival = "ef".repeat(32);
    let first = true;
    let failed = false;
    let renameError = null;
    const fsx = {
      ...fs,
      linkSync: () => { throw err("EPERM"); },
      writeSync: (fd, data, ...rest) => {
        // the temp file's write goes through; the final path's write fails
        if (first) { first = false; return fs.writeSync(fd, data, ...rest); }
        if (rivalWins) {
          fs.writeFileSync(`${file}.rival`, rival); // a new inode, made while ours still exists
          failed = true;
        }
        throw err("ENOSPC");
      },
      // (Windows can't rename over an open file, so the rival takes the path once this writer has closed its descriptor, as a real rival could.)
      closeSync: (fd) => {
        fs.closeSync(fd);
        if (failed) {
          failed = false;
          // kept, not thrown: the creator ignores a failed close, and would then rightly remove a file that is still its own
          try { fs.renameSync(`${file}.rival`, file); } catch (e) { renameError = e; }
        }
      },
    };
    assert.throws(() => readOrCreate(file, newKey, { fsx, valid: hexOfLength(64) }), /ENOSPC/);
    assert.equal(renameError, null, "the rival took the path (the test's own step)");
    if (rivalWins) assert.equal(fs.readFileSync(file, "utf8"), rival, "the rival's file survives");
    else assert.ok(!fs.existsSync(file), "our part-written file is removed");
    assert.ok(!names(root).some((x) => x.endsWith(".tmp")), "no temp left");
  }
});

// A Windows file id is 64 bits (the top 16 a reuse count), more than a plain number holds: two neighbouring files can share a rounded `ino`.
test("a rival's file whose id differs only past a number's precision is not taken for this writer's", () => {
  const file = SEAL.keyPath(fresh());
  const rival = "ef".repeat(32);
  const [mineId, rivalId] = [(40n << 48n) + 100_000n, (40n << 48n) + 100_001n];
  assert.equal(Number(mineId), Number(rivalId), "the two ids are one number");
  const withId = (st, id, opts) => Object.assign(st, { ino: opts?.bigint ? id : Number(id) });
  let writes = 0;
  const fsx = {
    ...fs,
    linkSync: () => { throw err("EPERM"); },
    writeSync: (fd, data, ...rest) => {
      if (++writes === 1) return fs.writeSync(fd, data, ...rest); // the temp file
      throw err("ENOSPC");
    },
    fstatSync: (fd, opts) => withId(fs.fstatSync(fd, opts), mineId, opts),
    lstatSync: (p, opts) => withId(fs.lstatSync(p, opts), rivalId, opts),
    closeSync: (fd) => {
      fs.closeSync(fd);
      if (writes === 2) fs.writeFileSync(file, rival);
    },
  };
  assert.throws(() => readOrCreate(file, newKey, { fsx, valid: hexOfLength(64) }), /ENOSPC/);
  assert.equal(fs.readFileSync(file, "utf8"), rival, "the rival's file survives");
});
