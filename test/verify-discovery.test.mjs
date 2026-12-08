// Verification discovery (verification plan D15): the session-start line naming
// verify-run shows once per project and host, only on hosts that have the command,
// only when the engine ships and the brief is delivered; install prints one line.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-verify-disc-"));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_HOOK_HOST"]) delete process.env[k];

const { DISCOVERY_HOSTS, discoveryFile, discoveryLine, pendingDiscovery } = await import("../src/memory/verify-discovery.mjs");
const { verifyInstallLine, verifyLine } = await import("../src/memory-install/install.mjs");
const { COMMAND_HOSTS, invocation } = await import("../src/memory-install/command-skills.mjs");
const { HOST_IDS } = await import("../src/memory/host-ids.mjs");
const ep = await import("../src/memory/episodic.mjs");
const { runSessionStart } = await import("../src/session-start.mjs");

// The two command hosts: the plugin host and the launcher host (typed with a dollar sign).
const [PLUGIN_HOST, LAUNCHER_HOST] = COMMAND_HOSTS;
const ROOT = path.join(HOME, "roots");
after(() => {
  ep.closeDb();
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test("the hook's host list and spelling match the command renderer's", () => {
  assert.deepEqual([...DISCOVERY_HOSTS], [...COMMAND_HOSTS]);
  for (const h of COMMAND_HOSTS) assert.ok(discoveryLine(h).includes(`\`${invocation(h, "verify-run")}\``), h);
});

test("once per project and host; marked only on commit", async () => {
  const root = path.join(ROOT, "a");
  const p = pendingDiscovery({ key: "proj-1", host: PLUGIN_HOST, root, engine: true });
  assert.equal(p.line, discoveryLine(PLUGIN_HOST));
  assert.ok(pendingDiscovery({ key: "proj-1", host: PLUGIN_HOST, root, engine: true }), "not committed (cut or not delivered): still pending");
  assert.equal(await p.commit(), true);
  assert.equal(pendingDiscovery({ key: "proj-1", host: PLUGIN_HOST, root, engine: true }), null, "second session: silent");
  assert.ok(pendingDiscovery({ key: "proj-1", host: LAUNCHER_HOST, root, engine: true }), "the other host has its own flag");
  assert.ok(pendingDiscovery({ key: "proj-2", host: PLUGIN_HOST, root, engine: true }), "another project still gets it once");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(discoveryFile(root), "utf8")).shown), [`${PLUGIN_HOST}:proj-1`]);
});

test("no line: hosts without the command, no engine, no project key, a broken flag file", async () => {
  const root = path.join(ROOT, "b");
  for (const h of HOST_IDS.filter((x) => !COMMAND_HOSTS.includes(x))) assert.equal(pendingDiscovery({ key: "p", host: h, root, engine: true }), null, h);
  assert.equal(pendingDiscovery({ key: "p", host: null, root, engine: true }), null);
  assert.equal(pendingDiscovery({ key: "p", host: PLUGIN_HOST, root, engine: false }), null, "engine not shipped yet");
  assert.equal(pendingDiscovery({ key: null, host: PLUGIN_HOST, root, engine: true }), null);
  fs.mkdirSync(path.join(root, "verify"), { recursive: true });
  fs.writeFileSync(discoveryFile(root), "{not json");
  assert.equal(pendingDiscovery({ key: "p", host: PLUGIN_HOST, root, engine: true }), null);
  assert.equal(fs.readFileSync(discoveryFile(root), "utf8"), "{not json", "a file it can't read is left alone");
});

test("install's line: command hosts only, each once, and only when the engine ships", () => {
  const plans = [{ host: { id: "cursor" }, action: "add" }, { host: { id: PLUGIN_HOST }, action: "plugin" }, { host: { id: LAUNCHER_HOST }, action: "add" }, { host: { id: LAUNCHER_HOST }, action: "same" }];
  const line = verifyInstallLine(plans, { engine: true });
  assert.equal(line, verifyLine([PLUGIN_HOST, LAUNCHER_HOST]));
  assert.equal(line.match(/verify-run/g).length, 2);
  assert.equal(verifyInstallLine(plans, { engine: false }), null);
  assert.equal(verifyInstallLine([{ host: { id: "cursor" }, action: "add" }], { engine: true }), null);
  assert.equal(verifyInstallLine([{ host: { id: PLUGIN_HOST }, action: "manual" }], { engine: true }), null, "not set up: no tip");
});

async function sessionStart(opts) {
  const write = process.stdout.write;
  let out = "";
  process.stdout.write = (chunk) => {
    out += chunk;
    return true;
  };
  try {
    await runSessionStart({ outputJson: true, ...opts });
  } finally {
    process.stdout.write = write;
  }
  return JSON.parse(out).hookSpecificOutput.additionalContext;
}

test("session start: the line once in the delivered brief, not on other hosts, not without the engine, not when recall is off", async (t) => {
  if (!(await ep.db())) return t.skip("no SQLite driver here");
  const cwd = path.join(HOME, "work", "app");
  fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
  const line = discoveryLine(PLUGIN_HOST);
  assert.ok(!(await sessionStart({ cwd, sessionId: "n1", host: "cursor", verifyEngine: true })).includes("verify-run"), "a host without the command");
  assert.ok(!(await sessionStart({ cwd, sessionId: "n2", host: PLUGIN_HOST, verifyEngine: false })).includes("verify-run"), "engine not shipped");
  assert.ok(!(await sessionStart({ cwd, sessionId: "n3", host: PLUGIN_HOST, recall: false, verifyEngine: true })).includes("verify-run"), "brief not delivered");
  assert.ok((await sessionStart({ cwd, sessionId: "s1", host: PLUGIN_HOST, verifyEngine: true })).includes(line), "first delivered start");
  assert.ok(!(await sessionStart({ cwd, sessionId: "s2", host: PLUGIN_HOST, verifyEngine: true })).includes("verify-run"), "then silent");
  assert.ok((await sessionStart({ cwd, sessionId: "s3", host: LAUNCHER_HOST, verifyEngine: true })).includes(discoveryLine(LAUNCHER_HOST)), "the other host once too");
});
