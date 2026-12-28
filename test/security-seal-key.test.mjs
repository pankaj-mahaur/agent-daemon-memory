// The install's signing key and the seals made with it (security/user-seal.mjs, read-or-create.mjs): sealRecord never makes a key,
// racing creators agree on one, and a repo's commands are trusted only with the user-only gate's proof.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { refMs } from "../testkit/timing.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-secdlg-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEAL = await import("../src/security/user-seal.mjs");
const GATE = await import("../src/security/user-only.mjs");
const { protectMain, writeOff } = await import("../src/memory/protect-cli.mjs");
const { registerAdRoot } = await import("../src/security/ad-roots.mjs");
const { testReviewToken } = await import("../testkit/memory-trust.mjs");

let n = 0;
function fresh() {
  const home = path.join(TMP, `h-${++n}`);
  const root = path.join(home, ".agent-daemon");
  const proj = path.join(home, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  return { home, root, proj };
}

test("sealRecord reads the key and never makes one: only setup and the user-only paths call ensureSealKey", async () => {
  const c = fresh();
  assert.throws(() => SEAL.sealRecord({ v: 1 }, SEAL.SEAL_PURPOSE.protectOff, { root: c.root }), /no signing key/);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false, "nothing was made");
  assert.equal(SEAL.verifySealed({ v: 1, mac: "0".repeat(64) }, SEAL.SEAL_PURPOSE.protectOff, { root: c.root }), false);
  // `protect on` (anyone may run it) makes no key and writes no epoch.
  const lines = [];
  assert.equal(await protectMain(["on"], { out: (l) => lines.push(l), env: {}, isTTY: () => true, root: c.root, command: (v) => `ad ${v}` }), 0);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false);
  assert.deepEqual(fs.readdirSync(path.join(c.root, "memory")), []);
  // The user-only paths make it: `protect off`, and a verify loosening.
  writeOff({ root: c.root, until: null, now: new Date() });
  assert.equal(SEAL.readSealKey(c.root)?.length, 64);
  assert.equal(SW.readSwitch({ root: c.root }).off, true);
  const d = fresh();
  const VS = await import("../src/verify/settings.mjs");
  const { userProof } = await import("../testkit/sealed-settings.mjs");
  assert.equal(VS.setVerifySetting("guard", "on", { env: { AD_ROOT: d.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }) }), "on");
  assert.equal(fs.existsSync(SEAL.keyPath(d.root)), false, "a write that only tightens makes no key");
  assert.equal(VS.setVerifySetting("guard", "off", { env: { AD_ROOT: d.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }), proof: await userProof() }), "off");
  assert.equal(SEAL.readSealKey(d.root)?.length, 64, "a loosening, past the gate, makes it");
  assert.equal(VS.verifySetting("guard", { env: { AD_ROOT: d.root } }), "off");
});

// ---- setup's tool.before entry and the plugin's -------------------------------------------------------------------

// ---- one creator for wrapup.key ---------------------------------------------------------------------------------------

test("ensureSealKey makes the key once, whoever races: no empty or half-written key is ever read", async () => {
  const { spawn } = await import("node:child_process");
  const c = fresh();
  const code = `import { ensureSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; console.log(ensureSealKey(process.argv[1]));`;
  const runOne = () => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code, c.root], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", (status) => resolve({ status, out: out.trim() }));
  });
  const all = await Promise.all(Array.from({ length: 12 }, runOne));
  for (const r of all) assert.equal(r.status, 0);
  const keys = new Set(all.map((r) => r.out));
  assert.equal(keys.size, 1, "every racer got the same key");
  const [key] = keys;
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(SEAL.keyPath(c.root), "utf8").trim(), key);
  assert.deepEqual(fs.readdirSync(path.join(c.root, "memory")), ["wrapup.key"], "no temp file left");
});

test("the shared creator waits for a file that is there but still empty (a writer in between) instead of taking it as the value", async () => {
  const { spawn } = await import("node:child_process");
  const { readOrCreate } = await import("../src/security/read-or-create.mjs");
  const c = fresh();
  const file = path.join(c.root, "memory", "late.key");
  const ready = path.join(c.root, "memory", "late.ready");
  fs.writeFileSync(file, "");
  const want = "ab".repeat(32);
  // Another process fills it in a moment after it says it is up (so a slow start can't make this flaky); this call blocks until it has.
  const child = spawn(process.execPath, ["-e", `const fs = require("node:fs"); fs.writeFileSync(${JSON.stringify(ready)}, ""); setTimeout(() => fs.writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(want)}), 120)`], { stdio: "ignore" });
  for (let i = 0; i < 400 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(fs.existsSync(ready), "the writer started");
  const got = readOrCreate(file, () => { throw new Error("must not make a second value"); });
  assert.equal(got, want);
  await new Promise((r) => child.on("close", r));
});

test("wrapup's signer and the user-seal use the same creator and format: one key between them", async () => {
  const c = fresh();
  const code = `import { signJson } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "wrapup", "sign.mjs")).href)}; import { readSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; signJson({ a: 1 }); console.log(readSealKey(process.env.AD_ROOT));`;
  const e = { ...process.env, AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: e, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^[0-9a-f]{64}$/, "the key sign.mjs made is one user-seal reads");
  assert.equal(fs.readFileSync(SEAL.keyPath(c.root), "utf8").trim(), r.stdout.trim());
});

// ---- the hook path stays light --------------------------------------------------------------------------------------------

test("tool.before loads neither the ancestry probe, the dialog code nor the user-only gate (they belong to the user-only CLI actions)", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  const log = path.join(c.home, "loaded.txt");
  const loader = path.join(c.home, "trace.mjs");
  fs.writeFileSync(loader, `import { registerHooks } from "node:module"; import fs from "node:fs";\nregisterHooks({ resolve(s, c, next) { const r = next(s, c); fs.appendFileSync(${JSON.stringify(log)}, r.url + "\\n"); return r; } });\n`);
  const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root };
  delete env.NODE_TEST_CONTEXT;
  delete env.AD_TOOL_SHELL;
  for (const command of ["ls -la", `echo x > ${c.root}/verify/settings.json`, "git status"]) {
    fs.rmSync(log, { force: true });
    const r = spawnSync(process.execPath, ["--import", `file://${loader}`, path.join(RUNTIME, "bin", "hook.mjs"), "tool.before", "--host", "claude-code"], { input: JSON.stringify({ session_id: "s", cwd: c.proj, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } }), env, encoding: "utf8", timeout: 30_000 });
    assert.equal(r.status, 0, r.stderr);
    const loaded = fs.readFileSync(log, "utf8");
    for (const heavy of ["memory/ancestry.mjs", "memory/dialog-code.mjs", "security/user-only.mjs"]) assert.ok(!loaded.includes(heavy), `${command}: ${heavy} was loaded`);
  }
});

test("the shared creator: a zero-byte key self-heals on the user-only path, the folder is private, no hard links falls back to an exclusive open, fsx is passed through", async () => {
  const { readOrCreate } = await import("../src/security/read-or-create.mjs");
  const c = fresh();
  // A zero-byte key (a dead writer's): ensureSealKey (user-only) replaces it whole; a plain reader gets an error, not an empty key or a rewrite.
  const file = SEAL.keyPath(c.root);
  fs.writeFileSync(file, "");
  assert.throws(() => readOrCreate(file, () => "ab".repeat(32)), /is empty/);
  assert.equal(fs.readFileSync(file, "utf8"), "", "a reader doesn't rewrite it");
  assert.equal(SEAL.readSealKey(c.root), null);
  const healed = SEAL.ensureSealKey(c.root);
  assert.match(healed, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(file, "utf8").trim(), healed);
  assert.equal(SEAL.ensureSealKey(c.root), healed, "and it is the key from then on");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["wrapup.key"]);
  // The folder it makes is 0700 (POSIX).
  if (process.platform !== "win32") {
    const d = path.join(TMP, `fresh-dir-${n}`, "memory");
    SEAL.ensureSealKey(path.dirname(d));
    assert.equal(fs.statSync(d).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(d, "wrapup.key")).mode & 0o077, 0, "the key is private");
  }
  // No hard links on this file system: the exclusive open, and the first writer still wins.
  const d2 = fresh();
  const noLinks = { ...fs, linkSync: () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } };
  const k1 = SEAL.ensureSealKey(d2.root, { fsx: noLinks });
  assert.match(k1, /^[0-9a-f]{64}$/);
  assert.equal(SEAL.ensureSealKey(d2.root, { fsx: noLinks }), k1);
  const second = readOrCreate(SEAL.keyPath(d2.root), () => "cd".repeat(32), { fsx: noLinks });
  assert.equal(second, k1, "an existing key is never replaced");
  // fsx reaches every call: a stand-in that records them sees the reads and the writes.
  const seen = new Set();
  const spy = new Proxy(fs, { get: (t, k) => (typeof t[k] === "function" ? (...a) => (seen.add(k), t[k](...a)) : t[k]) });
  SEAL.ensureSealKey(fresh().root, { fsx: spy });
  for (const call of ["lstatSync", "readFileSync", "mkdirSync", "openSync", "writeSync", "fsyncSync", "closeSync", "linkSync", "rmSync"]) assert.ok(seen.has(call), `fsx saw ${call}`);
});

test("the wrap-up signer and the seal's creator racing on one fresh root agree on one key (both use the shared creator)", async () => {
  const { spawn } = await import("node:child_process");
  const c = fresh();
  const sign = `import { signJson } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "wrapup", "sign.mjs")).href)}; import { readSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; signJson({ a: 1 }); console.log(readSealKey(process.env.AD_ROOT));`;
  const ensure = `import { ensureSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; console.log(ensureSealKey(process.env.AD_ROOT));`;
  const env = { ...process.env, AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  delete env.NODE_TEST_CONTEXT;
  const one = (code) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", (status) => resolve({ status, out: out.trim() }));
  });
  const all = await Promise.all([sign, ensure, sign, ensure, sign, ensure, sign, ensure].map(one));
  for (const r of all) assert.equal(r.status, 0);
  assert.equal(new Set(all.map((r) => r.out)).size, 1);
  assert.match(all[0].out, /^[0-9a-f]{64}$/);
});

test("trusting a repo's commands takes the user-only gate's proof (grantFingerprints, grantRepoTrust), as a verify loosening does", async () => {
  const { grantFingerprints, grantRepoTrust } = await import("../src/verify/repo-trust.mjs");
  const { userProof } = await import("../testkit/sealed-settings.mjs");
  const c = fresh();
  const env = { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  assert.throws(() => grantFingerprints("/some/repo", ["fp1"], { env }), /user's decision.*proof/s);
  assert.throws(() => grantFingerprints("/some/repo", ["fp1"], { env, proof: {} }), /proof/, "a proof nobody issued");
  assert.throws(() => grantRepoTrust({ root: "/some/repo", items: [{ fp: "fp1" }] }, { env }), /proof/);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false, "nothing was made without the proof");
  grantFingerprints("/some/repo", ["fp1"], { env, proof: await userProof() });
  assert.equal(SEAL.readSealKey(c.root)?.length, 64, "past the gate the grant makes the key");
  grantRepoTrust({ root: "/some/repo", items: [{ fp: "fp2" }] }, { env, proof: await userProof() });
});
