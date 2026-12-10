// The keys ad makes once (wrapup.key, pack-agent.key, the root id) have exactly one winner, whoever races and whichever way the file is put
// in place. Release blocker 3.4.1: on a loaded Windows runner 3 of 12 racers returned different wrapup.key values (a check-then-act in the
// creator: "no file" was decided by a read, then "is there a file?" was asked again, and a winner's link had landed in between; the heal
// branch then renamed the racer's own key over the winner's). These tests race real processes and also replay that interleaving on purpose.
// The link failure is injected through `fsx`, the file-system parameter of the creator (a test-only seam: no env knob, nothing outside the tests).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-sealrace-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEAL = await import("../src/security/user-seal.mjs");
const AGENT = await import("../src/security/agent-seal.mjs");
const { readOrCreate, newKey, hexOfLength } = await import("../src/security/read-or-create.mjs");
const href = (...p) => JSON.stringify(pathToFileURL(path.join(RUNTIME, ...p)).href);

let n = 0;
function fresh() {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
}

// What a racer's file system does about hard links: "link" works, "nolink" refuses with the given code, "mixed" alternates by racer.
const CHILD = (mod, fn) => `
import fs from "node:fs";
import { ${fn} } from ${href("src", "security", mod)};
const [root, mode, idx] = process.argv.slice(1);
const refuse = (code) => Object.assign(new Error(code), { code });
const noLink = { ...fs, linkSync: () => { throw refuse(["EPERM", "EXDEV", "ENOTSUP", "EACCES"][idx % 4]); } };
const fsx = mode === "nolink" || (mode === "mixed" && idx % 2) ? noLink : fs;
console.log(${fn}(root, { fsx }));
`;

function race(root, { count, mode, mod = "user-seal.mjs", fn = "ensureSealKey" }) {
  const code = CHILD(mod, fn);
  const one = (i) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code, root, mode, String(i)], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (status) => resolve({ status, out: out.trim(), err }));
  });
  return Promise.all(Array.from({ length: count }, (_, i) => one(i)));
}

for (const mode of ["link", "nolink", "mixed"]) {
  test(`24 racers x 3 rounds make wrapup.key once, links ${mode === "link" ? "available" : mode === "nolink" ? "refused" : "refused for half of them"}`, async () => {
    for (let round = 0; round < 3; round++) {
      const root = fresh();
      const all = await race(root, { count: 24, mode });
      for (const r of all) assert.equal(r.status, 0, r.err);
      const keys = new Set(all.map((r) => r.out));
      assert.equal(keys.size, 1, `round ${round}: every racer got the same key`);
      const [key] = keys;
      assert.match(key, /^[0-9a-f]{64}$/);
      assert.equal(fs.readFileSync(SEAL.keyPath(root), "utf8").trim(), key, "and it is the key on disk");
      assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["wrapup.key"], "no temp or lock file left");
    }
  });
}

for (const mode of ["link", "nolink", "mixed"]) {
  test(`24 racers x 2 rounds make pack-agent.key once (${mode})`, async () => {
    for (let round = 0; round < 2; round++) {
      const root = fresh();
      const all = await race(root, { count: 24, mode, mod: "agent-seal.mjs", fn: "ensureAgentKey" });
      for (const r of all) assert.equal(r.status, 0, r.err);
      const keys = new Set(all.map((r) => r.out));
      assert.equal(keys.size, 1, `round ${round}: every racer got the same key`);
      assert.equal(fs.readFileSync(AGENT.agentKeyPath(root), "utf8").trim(), [...keys][0]);
      assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["pack-agent.key"]);
    }
  });
}

// wrapup/sign.mjs makes wrapup.key with the same creator but without heal, while setup and the user-only paths use ensureSealKey (heal on): both
// kinds racing on one fresh root (ubuntu node 22 saw "2 !== 1" here before the fix). The signer's own call is replayed with the key's path and shape.
for (const mode of ["link", "nolink", "mixed"]) {
  test(`signer-style and ensureSealKey racers together make wrapup.key once (${mode})`, async () => {
    const code = `
import fs from "node:fs";
import path from "node:path";
import { newKey, readOrCreate, hexOfLength } from ${href("src", "security", "read-or-create.mjs")};
import { ensureSealKey, keyPath } from ${href("src", "security", "user-seal.mjs")};
const [root, mode, idx] = process.argv.slice(1);
const noLink = { ...fs, linkSync: () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } };
const fsx = mode === "nolink" || (mode === "mixed" && idx % 4 >= 2) ? noLink : fs;
console.log(idx % 2 ? ensureSealKey(root, { fsx }) : readOrCreate(keyPath(root), newKey, { valid: hexOfLength(64), fsx }));
`;
    for (let round = 0; round < 3; round++) {
      const root = fresh();
      const one = (i) => new Promise((resolve, reject) => {
        const p = spawn(process.execPath, ["--input-type=module", "-e", code, root, mode, String(i)], { stdio: ["ignore", "pipe", "pipe"] });
        let out = "";
        let err = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (err += d));
        p.on("error", reject);
        p.on("close", (status) => resolve({ status, out: out.trim(), err }));
      });
      const all = await Promise.all(Array.from({ length: 24 }, (_, i) => one(i)));
      for (const r of all) assert.equal(r.status, 0, r.err);
      assert.equal(new Set(all.map((r) => r.out)).size, 1, `round ${round}: one key`);
      assert.equal(fs.readFileSync(SEAL.keyPath(root), "utf8").trim(), all[0].out);
      assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["wrapup.key"]);
    }
  });
}

test("a zero-byte key and 24 racers: one healer wins, the rest read its key", async () => {
  for (const mode of ["link", "nolink"]) {
    const root = fresh();
    fs.writeFileSync(SEAL.keyPath(root), "");
    const all = await race(root, { count: 24, mode });
    for (const r of all) assert.equal(r.status, 0, r.err);
    const keys = new Set(all.map((r) => r.out));
    assert.equal(keys.size, 1, `${mode}: every racer got the same key`);
    assert.equal(fs.readFileSync(SEAL.keyPath(root), "utf8").trim(), [...keys][0]);
    assert.deepEqual(fs.readdirSync(path.join(root, "memory")), ["wrapup.key"], "no temp or lock file left");
  }
});

// The interleaving of the Windows failure, made certain: this racer's read finds no file, and before it does anything else a rival has put its
// key in place. Before the fix the creator asked "does it exist?" a second time, took the answer for an empty file to heal, and renamed its own key over the rival's.
test("a rival's key that lands between this racer's read and its next step is the key, not overwritten", () => {
  for (const noLinks of [false, true]) {
    const root = fresh();
    const file = SEAL.keyPath(root);
    const rival = "ab".repeat(32);
    let armed = true;
    const fsx = {
      ...fs,
      readFileSync(...a) {
        if (armed && a[0] === file) {
          armed = false;
          fs.writeFileSync(file, rival); // the rival's key is in place now ...
          throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); // ... but this read was just before it
        }
        return fs.readFileSync(...a);
      },
      existsSync: (...a) => fs.existsSync(...a),
      ...(noLinks ? { linkSync: () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } } : {}),
    };
    const got = SEAL.ensureSealKey(root, { fsx });
    assert.equal(got, rival, `links ${noLinks ? "refused" : "available"}: the rival's key is returned`);
    assert.equal(fs.readFileSync(file, "utf8"), rival, "and is still the file's content");
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ["wrapup.key"]);
  }
});

// The same interleaving for a creator that does not heal (the wrap-up signer's call, and the agent key's): before the fix it saw "no file", then "a file", and threw "is empty".
test("a rival's key landing after this reader's ENOENT is returned by a creator that doesn't heal (the signer's call)", () => {
  const root = fresh();
  const file = AGENT.agentKeyPath(root);
  const rival = "cd".repeat(32);
  let armed = true;
  const fsx = {
    ...fs,
    readFileSync(...a) {
      if (armed && a[0] === file) {
        armed = false;
        fs.writeFileSync(file, rival);
        throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      }
      return fs.readFileSync(...a);
    },
  };
  assert.equal(readOrCreate(file, newKey, { fsx, valid: hexOfLength(64) }), rival);
  assert.equal(AGENT.ensureAgentKey(root), rival);
  assert.equal(fs.readFileSync(file, "utf8"), rival);
});

test("without hard links the value is made by an exclusive open and is never a copy or a rename over a file", () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  const calls = [];
  const spy = new Proxy(fs, {
    get: (t, k) => (typeof t[k] === "function" ? (...a) => (calls.push(k), k === "linkSync" ? (() => { throw Object.assign(new Error("EXDEV"), { code: "EXDEV" }); })() : t[k](...a)) : t[k]),
  });
  const k = SEAL.ensureSealKey(root, { fsx: spy });
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.ok(calls.includes("openSync") && calls.includes("fsyncSync"), "written to the final path with an exclusive open, then fsynced");
  assert.ok(!calls.includes("renameSync") && !calls.includes("copyFileSync"), "no overwrite-capable call on the create path");
  assert.equal(fs.readFileSync(file, "utf8"), k);
});

test("a reader waits for a part-written value (the exclusive-open fallback) until it has the expected shape", async () => {
  const root = fresh();
  const file = path.join(root, "memory", "part.key");
  const want = newKey();
  fs.writeFileSync(file, want.slice(0, 20)); // a writer in between: not yet the whole key
  const ready = path.join(root, "memory", "part.ready");
  const child = spawn(process.execPath, ["-e", `const fs = require("node:fs"); fs.writeFileSync(${JSON.stringify(ready)}, ""); setTimeout(() => fs.writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(want)}), 150)`], { stdio: "ignore" });
  for (let i = 0; i < 400 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(fs.existsSync(ready));
  assert.equal(readOrCreate(file, () => { throw new Error("must not make a second value"); }, { valid: hexOfLength(64) }), want);
  await new Promise((r) => child.on("close", r));
});

test("a file that is there with content that is not the shape is returned for the caller to refuse, never replaced", () => {
  const root = fresh();
  const file = SEAL.keyPath(root);
  fs.writeFileSync(file, "not-a-key");
  assert.throws(() => SEAL.ensureSealKey(root), /isn't readable/);
  assert.equal(fs.readFileSync(file, "utf8"), "not-a-key");
});
