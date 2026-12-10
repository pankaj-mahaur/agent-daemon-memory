// P0.2: the agent-side signer (security/agent-seal.mjs) and its key.
//   - a MAC it makes never verifies as a user-seal purpose, and a user seal never verifies here
//   - its purposes are a frozen enum, share no value with the user's, and a name outside it throws
//   - its key is its own file, 0600, made once (concurrent creators agree), never a link, never made by a reader
//   - the module's text imports nothing from user-seal and names no user-seal purpose

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sealRecord as sealWithKey, ensureSealKey, verifySealed, SEAL_PURPOSE, keyPath as userKeyPath } from "../src/security/user-seal.mjs";
// (sealRecord never makes a key: a test that plays the user makes it first.)
const sealRecord = (rec, purpose, o) => (ensureSealKey(o.root), sealWithKey(rec, purpose, o));
import { sealAgent, verifyAgent, readAgentKey, ensureAgentKey, agentKeyPath, AGENT_SEAL_PURPOSE, AGENT_KEY_FILE } from "../src/security/agent-seal.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-agseal-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
};
const POSIX = { skip: process.platform === "win32" };

test("the agent purposes are frozen and share no value with the user's", () => {
  assert.ok(Object.isFrozen(AGENT_SEAL_PURPOSE));
  const user = new Set(Object.values(SEAL_PURPOSE));
  for (const v of Object.values(AGENT_SEAL_PURPOSE)) assert.equal(user.has(v), false, `${v} is a user-seal purpose`);
  assert.deepEqual(Object.values(AGENT_SEAL_PURPOSE).sort(), ["handoff-bound", "handoff-record", "map-index", "plan-record", "plan-round", "skill-evals"]);
  assert.throws(() => {
    AGENT_SEAL_PURPOSE.extra = "x";
  }, TypeError);
});

test("a name outside the enum throws, including every user-seal purpose", () => {
  const root = fresh();
  for (const p of [...Object.values(SEAL_PURPOSE), "nope", "", undefined, null]) {
    assert.throws(() => sealAgent({ a: 1 }, p, { root }), /not an agent seal purpose/, String(p));
    assert.equal(verifyAgent({ a: 1, mac: "0".repeat(64) }, p, { root }), false);
  }
  assert.equal(fs.existsSync(agentKeyPath(root)), false, "a refused purpose makes no key");
});

test("a MAC made here never verifies as a user seal, and the reverse (different key, domain and purposes)", () => {
  const root = fresh();
  const rec = { v: 1, x: "same" };
  const a = sealAgent(rec, AGENT_SEAL_PURPOSE.planRecord, { root });
  const u = sealRecord(rec, SEAL_PURPOSE.verifySettings, { root });
  assert.equal(verifyAgent(a, AGENT_SEAL_PURPOSE.planRecord, { root }), true);
  assert.equal(verifySealed(u, SEAL_PURPOSE.verifySettings, { root }), true);
  for (const p of Object.values(SEAL_PURPOSE)) assert.equal(verifySealed(a, p, { root }), false, `agent MAC as user ${p}`);
  for (const p of Object.values(AGENT_SEAL_PURPOSE)) assert.equal(verifyAgent(u, p, { root }), false, `user MAC as agent ${p}`);
  // Even with the same purpose string and the same key text, the domain tag keeps them apart.
  const sameKey = fs.readFileSync(agentKeyPath(root), "utf8");
  fs.writeFileSync(userKeyPath(root), sameKey, { mode: 0o600 });
  const u2 = sealRecord(rec, "plan-record", { root });
  assert.equal(verifyAgent(u2, AGENT_SEAL_PURPOSE.planRecord, { root }), false, "same key, same purpose, other domain");
  assert.equal(verifySealed(a, "plan-record", { root }), false);
});

test("the purpose and the place are part of what is signed", () => {
  const root = fresh();
  const a = sealAgent({ id: "p1" }, AGENT_SEAL_PURPOSE.planRecord, { root, bind: "plans/prj_a/p1.json" });
  assert.equal(verifyAgent(a, AGENT_SEAL_PURPOSE.planRecord, { root, bind: "plans/prj_a/p1.json" }), true);
  assert.equal(verifyAgent(a, AGENT_SEAL_PURPOSE.planRound, { root, bind: "plans/prj_a/p1.json" }), false, "other purpose");
  assert.equal(verifyAgent(a, AGENT_SEAL_PURPOSE.planRecord, { root, bind: "plans/prj_b/p1.json" }), false, "copied to another project");
  assert.equal(verifyAgent({ ...a, id: "p2" }, AGENT_SEAL_PURPOSE.planRecord, { root, bind: "plans/prj_a/p1.json" }), false, "edited");
  // Key order never changes a signature.
  assert.equal(verifyAgent({ mac: a.mac, id: "p1" }, AGENT_SEAL_PURPOSE.planRecord, { root, bind: "plans/prj_a/p1.json" }), true);
});

test("the key: its own file, 0600, made on first seal, never by a reader, never exported shape", POSIX, () => {
  const root = fresh();
  assert.equal(AGENT_KEY_FILE, "pack-agent.key");
  assert.equal(readAgentKey(root), null);
  assert.equal(verifyAgent({ mac: "0".repeat(64) }, AGENT_SEAL_PURPOSE.planRecord, { root }), false);
  assert.equal(fs.existsSync(agentKeyPath(root)), false, "a reader makes no key");
  sealAgent({ a: 1 }, AGENT_SEAL_PURPOSE.mapIndex, { root });
  const st = fs.statSync(agentKeyPath(root));
  assert.equal(st.mode & 0o777, 0o600);
  assert.match(fs.readFileSync(agentKeyPath(root), "utf8"), /^[0-9a-f]{64}$/);
  assert.notEqual(agentKeyPath(root), userKeyPath(root));
  assert.equal(fs.existsSync(userKeyPath(root)), false, "sealing as the agent never makes the user's key");
  const k = readAgentKey(root);
  assert.equal(ensureAgentKey(root), k, "made once");
});

test("a link, a folder or a malformed file in the key's place is refused, not used", POSIX, () => {
  const a = fresh();
  fs.writeFileSync(path.join(TMP, "elsewhere.key"), "a".repeat(64));
  fs.symlinkSync(path.join(TMP, "elsewhere.key"), agentKeyPath(a));
  assert.throws(() => sealAgent({}, AGENT_SEAL_PURPOSE.mapIndex, { root: a }), /plain file/);
  assert.equal(readAgentKey(a), null);
  const b = fresh();
  fs.writeFileSync(agentKeyPath(b), "not a key");
  assert.throws(() => sealAgent({}, AGENT_SEAL_PURPOSE.mapIndex, { root: b }), /isn't readable/);
  const c = fresh();
  fs.mkdirSync(agentKeyPath(c));
  assert.throws(() => sealAgent({}, AGENT_SEAL_PURPOSE.mapIndex, { root: c }), /plain file/);
});

test("concurrent first uses agree on one key", POSIX, async () => {
  const root = fresh();
  const { spawn } = await import("node:child_process");
  const { outsideRunnerEnv } = await import("../testkit/child-env.mjs");
  const mod = fileURLToPath(new URL("../src/security/agent-seal.mjs", import.meta.url));
  const code = `import(${JSON.stringify(mod)}).then((m) => process.stdout.write(m.ensureAgentKey(${JSON.stringify(root)})))`;
  const run = () =>
    new Promise((resolve, reject) => {
      const c = spawn(process.execPath, ["-e", code], { env: outsideRunnerEnv({ home: TMP }), stdio: ["ignore", "pipe", "inherit"] });
      let out = "";
      c.stdout.on("data", (d) => (out += d));
      c.on("exit", (code2) => (code2 === 0 ? resolve(out) : reject(new Error(`exit ${code2}`))));
    });
  const keys = await Promise.all(Array.from({ length: 6 }, run));
  assert.equal(new Set(keys).size, 1);
  assert.equal(readAgentKey(root), keys[0]);
});

test("the module imports nothing from user-seal and names no user-seal purpose", () => {
  const text = fs.readFileSync(new URL("../src/security/agent-seal.mjs", import.meta.url), "utf8");
  const code = text.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(code, /user-seal|user-only|user-proof/);
  for (const v of Object.values(SEAL_PURPOSE)) assert.equal(text.includes(`"${v}"`), false, `names ${v}`);
  for (const v of ["verify-settings", "pack-settings", "pack-settings-epoch", "plan-approve", "map-accepted", "handoff-reviewed"]) assert.equal(text.includes(v), false, `mentions ${v}`);
});

test("F3: sealing is over the record as JSON keeps it: undefined dropped, NaN, Infinity and BigInt refused", () => {
  const root = fresh();
  const a = sealAgent({ x: 1, gone: undefined }, AGENT_SEAL_PURPOSE.planRecord, { root });
  assert.equal("gone" in a, false);
  assert.equal(verifyAgent(JSON.parse(JSON.stringify(a)), AGENT_SEAL_PURPOSE.planRecord, { root }), true, "what is read back verifies");
  for (const bad of [NaN, Infinity, -Infinity, 1n]) assert.throws(() => sealAgent({ x: bad }, AGENT_SEAL_PURPOSE.planRecord, { root }), TypeError, String(bad));
  assert.throws(() => sealAgent([1], AGENT_SEAL_PURPOSE.planRecord, { root }), /is an object/);
});

test("F5: the key is never made through a memory/ link", POSIX, () => {
  const root = fresh();
  const out = path.join(TMP, "key-out");
  fs.mkdirSync(out);
  fs.rmSync(path.join(root, "memory"), { recursive: true });
  fs.symlinkSync(out, path.join(root, "memory"));
  assert.throws(() => ensureAgentKey(root), /plain folder/);
  assert.throws(() => sealAgent({}, AGENT_SEAL_PURPOSE.mapIndex, { root }), /plain folder/);
  assert.deepEqual(fs.readdirSync(out), [], "no key landed behind the link");
  assert.equal(readAgentKey(root), null);
});

test("F6: a key file with a second name (a hard link) is no key", POSIX, () => {
  const root = fresh();
  const k = ensureAgentKey(root);
  const rec = sealAgent({ a: 1 }, AGENT_SEAL_PURPOSE.mapIndex, { root });
  assert.equal(readAgentKey(root), k);
  const copy = path.join(TMP, "key-hardlink");
  fs.linkSync(agentKeyPath(root), copy);
  assert.equal(readAgentKey(root), null);
  assert.equal(verifyAgent(rec, AGENT_SEAL_PURPOSE.mapIndex, { root }), false, "nothing verifies while the key has another name");
  assert.throws(() => ensureAgentKey(root), /isn't readable/);
  fs.rmSync(copy);
  assert.equal(readAgentKey(root), k);
  assert.equal(verifyAgent(rec, AGENT_SEAL_PURPOSE.mapIndex, { root }), true);
});
