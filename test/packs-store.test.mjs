// P0.2: packs/store.mjs, the packs' own record writer.
// Links (file, folder, hard) are refused, files are written 0600 by temp file and rename, a record whose seal does not match its
// bytes or its place reads as absent, oversize files are refused, and concurrent writers never leave a half-written record.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RECORD_STORES, StoreRefusal, listProjects, listRecords, readRecord, readRecordChecked, recordPath, writeRecord } from "../src/packs/store.mjs";
import { agentKeyPath } from "../src/security/agent-seal.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pstore-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
};
const POSIX = { skip: process.platform === "win32" };
const P = "prj_abc123";

test("write then read: format 1, a MAC, 0600, folders 0700, and no temp file left", POSIX, () => {
  const root = fresh();
  const { file } = writeRecord(root, "plans", P, "plan-1", { title: "x", items: [1, 2] });
  assert.equal(file, recordPath(root, "plans", P, "plan-1"));
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  for (const d of [path.join(root, "memory", "plans"), path.join(root, "memory", "plans", P)]) assert.equal(fs.statSync(d).mode & 0o077, 0, d);
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(raw.format, 1);
  assert.match(raw.mac, /^[0-9a-f]{64}$/);
  const r = readRecordChecked(root, "plans", P, "plan-1");
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.record, mac: undefined }, { title: "x", items: [1, 2], format: 1, mac: undefined });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["plan-1.json"]);
  // Rewriting replaces it.
  writeRecord(root, "plans", P, "plan-1", { title: "y" });
  assert.equal(readRecord(root, "plans", P, "plan-1").title, "y");
  assert.deepEqual(listRecords(root, "plans", P), ["plan-1"]);
  assert.deepEqual(listProjects(root, "plans"), [P]);
});

test("the stores and their purposes are fixed: an unknown store, a bad key or a bad name throws", () => {
  const root = fresh();
  assert.ok(Object.isFrozen(RECORD_STORES));
  for (const s of Object.values(RECORD_STORES)) assert.ok(Object.isFrozen(s));
  for (const store of ["nope", "../plans", "", "toString", "__proto__", "skill-usage"]) assert.throws(() => writeRecord(root, store, P, "a", {}), StoreRefusal, store);
  for (const key of ["", "..", "a/b", ".hidden", "a\0b", "x".repeat(200), undefined, "~prj"]) assert.throws(() => writeRecord(root, "plans", key, "a", {}), /bad project key/, String(key));
  for (const name of ["", "..", "a/b", ".tmp", "a.json/", "x".repeat(200), undefined]) assert.throws(() => writeRecord(root, "plans", P, name, {}), /bad record name/, String(name));
  assert.throws(() => writeRecord(root, "plans", P, "a", [1]), /record is an object/);
  assert.equal(fs.existsSync(path.join(root, "memory", "plans")), false, "a refused write makes no folder");
});

test("a record whose bytes were edited, or that was copied to another place, reads as absent", () => {
  const root = fresh();
  const { file } = writeRecord(root, "handoffs", P, "h1", { branch: "main", n: 1 });
  const good = fs.readFileSync(file, "utf8");
  const bad = (text, reason) => {
    fs.writeFileSync(file, text);
    const r = readRecordChecked(root, "handoffs", P, "h1");
    assert.deepEqual([r.ok, r.reason], [false, reason], text.slice(0, 60));
    assert.equal(readRecord(root, "handoffs", P, "h1"), null);
  };
  bad(good.replace('"n":1', '"n":2'), "bad-seal");
  bad(good.replace(/"mac":"[0-9a-f]{64}"/, `"mac":"${"0".repeat(64)}"`), "bad-seal");
  bad(JSON.stringify({ branch: "main", format: 1 }), "bad-seal"); // no MAC
  bad(good.replace('"format":1', '"format":2'), "bad-format");
  bad("{not json", "bad-format");
  bad("[]", "bad-format");
  fs.writeFileSync(file, good);
  assert.equal(readRecord(root, "handoffs", P, "h1").branch, "main");
  // Copied to another record name or project: the MAC is bound to the place.
  fs.mkdirSync(path.join(root, "memory", "handoffs", "prj_other"));
  fs.copyFileSync(file, path.join(root, "memory", "handoffs", "prj_other", "h1.json"));
  fs.copyFileSync(file, path.join(root, "memory", "handoffs", P, "h2.json"));
  assert.equal(readRecordChecked(root, "handoffs", "prj_other", "h1").reason, "bad-seal");
  assert.equal(readRecordChecked(root, "handoffs", P, "h2").reason, "bad-seal");
  // Copied to another store: the purpose differs too.
  fs.mkdirSync(path.join(root, "memory", "plans", P), { recursive: true });
  fs.copyFileSync(file, path.join(root, "memory", "plans", P, "h1.json"));
  assert.equal(readRecordChecked(root, "plans", P, "h1").reason, "bad-seal");
  assert.equal(readRecordChecked(root, "plans", P, "missing").reason, "absent");
  assert.equal(readRecordChecked(root, "map", "prj_none", "x").reason, "absent");
});

test("a record sealed by another install's key reads as absent", () => {
  const a = fresh();
  const b = fresh();
  const { file } = writeRecord(a, "plans", P, "p", { t: 1 });
  writeRecord(b, "plans", P, "p", { t: 2 }); // makes b's key
  fs.mkdirSync(path.join(b, "memory", "plans", P), { recursive: true });
  fs.copyFileSync(file, path.join(b, "memory", "plans", P, "p.json"));
  assert.equal(readRecord(b, "plans", P, "p"), null);
  assert.equal(readRecord(a, "plans", P, "p").t, 1);
});

test("an oversize record is refused on write and read as oversize", () => {
  const root = fresh();
  assert.throws(() => writeRecord(root, "handoffs", P, "big", { pad: "x".repeat(RECORD_STORES.handoffs.maxBytes) }), /too large/);
  assert.equal(listRecords(root, "handoffs", P).length, 0);
  const { file } = writeRecord(root, "handoffs", P, "ok", { a: 1 });
  fs.writeFileSync(file, " ".repeat(RECORD_STORES.handoffs.maxBytes + 1));
  assert.equal(readRecordChecked(root, "handoffs", P, "ok").reason, "oversize");
});

test("a link as the record file is refused on write and read, and the link's target is left alone", POSIX, () => {
  const root = fresh();
  writeRecord(root, "plans", P, "seed", { a: 1 });
  const dir = path.join(root, "memory", "plans", P);
  const outside = path.join(TMP, "outside.txt");
  fs.writeFileSync(outside, "keep");
  fs.symlinkSync(outside, path.join(dir, "evil.json"));
  assert.throws(() => writeRecord(root, "plans", P, "evil", { a: 2 }), /not a plain file/);
  assert.equal(fs.readFileSync(outside, "utf8"), "keep");
  assert.equal(readRecordChecked(root, "plans", P, "evil").reason, "link");
  assert.deepEqual(listRecords(root, "plans", P), ["seed"], "a link is not listed");
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
  // A dangling link too.
  fs.symlinkSync(path.join(TMP, "nowhere"), path.join(dir, "dangling.json"));
  assert.throws(() => writeRecord(root, "plans", P, "dangling", { a: 1 }), /not a plain file/);
  assert.equal(fs.existsSync(path.join(TMP, "nowhere")), false);
});

test("a link as any folder in the path is refused (store, project, memory)", POSIX, () => {
  const out = path.join(TMP, "out-dir");
  fs.mkdirSync(out, { recursive: true });
  // project folder is a link
  let root = fresh();
  fs.mkdirSync(path.join(root, "memory", "plans"));
  fs.symlinkSync(out, path.join(root, "memory", "plans", P));
  assert.throws(() => writeRecord(root, "plans", P, "a", {}), /a link in the path/);
  assert.equal(readRecordChecked(root, "plans", P, "a").reason, "link");
  assert.deepEqual(listRecords(root, "plans", P), []);
  // store folder is a link
  root = fresh();
  fs.symlinkSync(out, path.join(root, "memory", "handoffs"));
  assert.throws(() => writeRecord(root, "handoffs", P, "a", {}), /a link in the path/);
  assert.deepEqual(listProjects(root, "handoffs"), []);
  // memory is a link
  root = fresh();
  fs.rmSync(path.join(root, "memory"), { recursive: true });
  fs.symlinkSync(out, path.join(root, "memory"));
  assert.throws(() => writeRecord(root, "map", P, "a", {}), /a link in the path/);
  assert.deepEqual(fs.readdirSync(out), [], "nothing was written through any link");
});

test("a hard link to the record is refused (before the write, and when read)", POSIX, () => {
  const root = fresh();
  const { file } = writeRecord(root, "plans", P, "p", { a: 1 });
  const other = path.join(TMP, "hard-copy");
  fs.linkSync(file, other);
  assert.throws(() => writeRecord(root, "plans", P, "p", { a: 2 }), /other links/);
  assert.equal(fs.readFileSync(other, "utf8"), fs.readFileSync(file, "utf8"), "the other name is unchanged");
  assert.equal(readRecordChecked(root, "plans", P, "p").reason, "hard-link");
  fs.rmSync(other);
  assert.equal(readRecordChecked(root, "plans", P, "p").ok, true);
});

test("the folder swapped for a link between the temp write and the rename is caught", POSIX, () => {
  const root = fresh();
  writeRecord(root, "plans", P, "p", { a: 1 });
  const dir = path.join(root, "memory", "plans", P);
  const out = path.join(TMP, "swap-out");
  fs.mkdirSync(out);
  // Swap on the first realpath of the folder after the temp file is open: wrap fs.fsyncSync (called right before it).
  const real = fs.fsyncSync;
  let swapped = false;
  fs.fsyncSync = (fd) => {
    real(fd);
    if (swapped) return;
    swapped = true;
    fs.renameSync(dir, `${dir}.moved`);
    fs.symlinkSync(out, dir);
  };
  try {
    assert.throws(() => writeRecord(root, "plans", P, "p", { a: 2 }), StoreRefusal);
  } finally {
    fs.fsyncSync = real;
  }
  assert.deepEqual(fs.readdirSync(out), [], "nothing landed outside the root");
});

test("a mode bit set on a record by someone else reads fine but a write puts 0600 back", POSIX, () => {
  const root = fresh();
  const { file } = writeRecord(root, "plans", P, "p", { a: 1 });
  fs.chmodSync(file, 0o644);
  writeRecord(root, "plans", P, "p", { a: 2 });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test("concurrent writers (processes) never leave a half-written or unverifiable record", POSIX, async () => {
  const root = fresh();
  writeRecord(root, "plans", P, "seed", { s: 1 }); // the key exists before the race
  const { spawn } = await import("node:child_process");
  const { outsideRunnerEnv } = await import("../testkit/child-env.mjs");
  const mod = fileURLToPath(new URL("../src/packs/store.mjs", import.meta.url));
  const code = `import(${JSON.stringify(mod)}).then((m) => { for (let i = 0; i < 40; i++) m.writeRecord(${JSON.stringify(root)}, "plans", ${JSON.stringify(P)}, "race", { who: process.argv[1], i, pad: "y".repeat(5000) }); })`;
  const run = (who) =>
    new Promise((resolve, reject) => {
      const c = spawn(process.execPath, ["-e", code, who], { env: outsideRunnerEnv({ home: TMP }), stdio: "inherit" });
      c.on("exit", (x) => (x === 0 ? resolve() : reject(new Error(`exit ${x}`))));
    });
  let reads = 0;
  const bad = [];
  const watcher = setInterval(() => {
    const r = readRecordChecked(root, "plans", P, "race");
    if (r.reason !== "absent") reads++;
    if (!r.ok && r.reason !== "absent") bad.push(r.reason);
  }, 2);
  try {
    await Promise.all(["a", "b", "c", "d"].map(run));
  } finally {
    clearInterval(watcher);
  }
  assert.deepEqual(bad, [], "a reader saw a record that did not verify while writers were replacing it");
  assert.equal(readRecordChecked(root, "plans", P, "race").ok, true);
  assert.deepEqual(fs.readdirSync(path.join(root, "memory", "plans", P)).sort(), ["race.json", "seed.json"]);
  assert.ok(reads > 0, "the reader saw the record at least once");
});

test("the key file is made by the first write and stays 0600", POSIX, () => {
  const root = fresh();
  assert.equal(fs.existsSync(agentKeyPath(root)), false);
  writeRecord(root, "map", P, "index", { sections: [] });
  assert.equal(fs.statSync(agentKeyPath(root)).mode & 0o777, 0o600);
});

test("F3/F9: undefined fields are dropped and the record still verifies; NaN, Infinity and BigInt are refused, not sealed as something else", () => {
  const root = fresh();
  writeRecord(root, "plans", P, "u", { a: 1, gone: undefined, nested: { x: undefined, y: [1, undefined, 3] } });
  const r = readRecordChecked(root, "plans", P, "u");
  assert.equal(r.ok, true, r.reason);
  assert.equal("gone" in r.record, false);
  assert.deepEqual(r.record.nested, { y: [1, null, 3] }, "an undefined array item is the null JSON makes of it, signed as such");
  for (const [label, v] of [["NaN", NaN], ["Infinity", Infinity], ["-Infinity", -Infinity]]) {
    assert.throws(() => writeRecord(root, "plans", P, "bad", { n: v }), StoreRefusal, label);
    assert.throws(() => writeRecord(root, "plans", P, "bad", { deep: { list: [1, v] } }), /JSON/, `${label} nested`);
  }
  assert.throws(() => writeRecord(root, "plans", P, "bad", { big: 10n }), StoreRefusal);
  assert.throws(() => writeRecord(root, "plans", P, "bad", { deep: [{ big: 1n }] }), /BigInt/);
  assert.throws(() => writeRecord(root, "plans", P, "bad", { toJSON() { throw new Error("nope"); } }), StoreRefusal);
  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => writeRecord(root, "plans", P, "bad", cyc), StoreRefusal);
  assert.deepEqual(listRecords(root, "plans", P), ["u"], "a refused record leaves nothing behind");
  assert.deepEqual(fs.readdirSync(path.join(root, "memory", "plans", P)), ["u.json"]);
});
