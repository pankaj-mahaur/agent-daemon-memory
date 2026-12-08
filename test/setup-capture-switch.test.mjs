// install without a terminal (record-tool capture), then setup in one (the hooks):
// setup switches Claude Code's entry to hooks capture, so doctor shows no capture.double.
// Fake home and a fake `claude` (testkit/fake-claude.mjs) only.

// (no seams: runs from any shell)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "testkit", "fake-claude.mjs");
const { makeContext, install } = await import("../src/memory-install/install.mjs");
const { setup } = await import("../src/memory-install/setup.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { readLedger } = await import("../src/memory-install/ledger.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test("install (no terminal) then setup --no-plugin: the entry moves to hooks capture; doctor has no capture.double", async () => {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-capswitch-home-"));
  made.push(h);
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  const env = {
    HOME: h, USERPROFILE: h, CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: path.join(h, ".agent-daemon"),
    FAKE_CLAUDE_STATE: path.join(h, "fake-claude-state.json"), FAKE_CLAUDE_LOG: path.join(h, "fake-claude.log"),
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  };
  const lines = [];
  let tty = false;
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT, viaLauncher: false, node: "node",
    resolve: (name) => (name === "claude" ? { cmd: process.execPath, prefix: [SHIM], via: "env", file: SHIM } : null),
    out: (l) => lines.push(String(l)),
    ask: async () => "",
    isTTY: () => tty,
    claudeVersion: async () => "2.1.319",
    rulesExist: () => false,
    lockWaitMs: 50,
  });
  const text = () => lines.join("\n");
  assert.equal(await install({ ctx, hosts: ["claude-code"], noPlugin: true, yes: true }), 2, text());
  assert.match(text(), /Finish in a terminal/);
  assert.equal(readLedger(env.AD_ROOT).hosts["claude-code"].capture, "tools");

  tty = true;
  lines.length = 0;
  assert.equal(await setup({ ctx, hosts: ["claude-code"], noPlugin: true }), 0, text());
  assert.equal(readLedger(env.AD_ROOT).hosts["claude-code"].capture, "hooks", text());
  assert.match(text(), /the memory hooks capture now, so the record tools are off/);
  const log = fs.readFileSync(env.FAKE_CLAUDE_LOG, "utf8");
  assert.match(log, /--capture"?,"?hooks|capture.{0,4}hooks/, log);

  lines.length = 0;
  await doctor({ ctx, hosts: ["claude-code"] });
  assert.doesNotMatch(text(), /✗.*capture\.double|record tools both capture/, text());
});
