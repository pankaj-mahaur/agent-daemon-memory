// P5.3: the memory installer end to end, in fake homes only (HOME, USERPROFILE,
// APPDATA, XDG_CONFIG_HOME, CODEX_HOME, CLAUDE_CONFIG_DIR, AD_ROOT), with a
// fake `claude` (testkit/fake-claude.mjs). Real host configs are never read.
// The review-round cases (C1, H1-H3, M1, M4, L1), split from memory-install.test.mjs so neither file passes the
// 180 s per-file test timeout on a slow Windows runner.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseToml } from "smol-toml";
import { parse as parseJsonc } from "jsonc-parser";
import { isVersionedNodePath } from "../src/install/node-path.mjs";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "testkit", "fake-claude.mjs");
const REAL_HOME = (() => {
  try {
    return os.userInfo().homedir;
  } catch {
    return null;
  }
})();
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const { makeContext, install, uninstall, status } = await import("../src/memory-install/install.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { readLedger } = await import("../src/memory-install/ledger.mjs");
const { BEGIN } = await import("../src/memory-install/edit-toml.mjs");

/** A fake home with the hosts asked for; ctx with the fake claude when `claude` is on. */
function home({ claude = true, claudeDir = true, codex = true, cursor = true, files = {} } = {}) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-install-home-"));
  made.push(h);
  if (REAL_HOME) assert.notEqual(path.resolve(h).toLowerCase(), path.resolve(REAL_HOME).toLowerCase());
  if (claudeDir) fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  if (codex) fs.mkdirSync(path.join(h, ".codex"), { recursive: true });
  if (cursor) fs.mkdirSync(path.join(h, ".cursor"), { recursive: true });
  for (const [rel, text] of Object.entries(files)) fs.writeFileSync(path.join(h, rel), text);
  const env = {
    HOME: h, USERPROFILE: h, APPDATA: path.join(h, "AppData"), XDG_CONFIG_HOME: path.join(h, ".config"),
    CODEX_HOME: path.join(h, ".codex"), CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: path.join(h, ".agent-daemon"),
    FAKE_CLAUDE_STATE: path.join(h, "fake-claude-state.json"), FAKE_CLAUDE_LOG: path.join(h, "fake-claude.log"),
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  };
  const lines = [];
  const answers = [];
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT,
    resolve: (name) => (name === "claude" && claude ? { cmd: process.execPath, prefix: [SHIM], via: "env", file: SHIM } : null),
    out: (l) => lines.push(String(l)),
    ask: async () => answers.shift() ?? "",
    // No terminal, whatever runs the tests: setup's own step is then skipped (L3).
    isTTY: () => false,
    // These tests are about the MCP entries: install --no-setup (setup has its own tests).
    noSetup: true,
  });
  return { h, env, ctx, lines, answers, text: () => lines.join("\n"), claudeLog: () => (fs.existsSync(env.FAKE_CLAUDE_LOG) ? fs.readFileSync(env.FAKE_CLAUDE_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []) };
}
const read = (p) => fs.readFileSync(p);
const codexFile = (h) => path.join(h, ".codex", "config.toml");
const cursorFile = (h) => path.join(h, ".cursor", "mcp.json");

test("review C1: edits made between the first install and an upgrade survive uninstall", async () => {
  // No mcp.json before the first install, then the user adds a server, then an upgrade.
  const t = home({ claude: false, claudeDir: false, codex: false });
  await install({ ctx: t.ctx, yes: true });
  const j = JSON.parse(fs.readFileSync(cursorFile(t.h), "utf8"));
  j.mcpServers.mine = { command: "mine" };
  fs.writeFileSync(cursorFile(t.h), JSON.stringify(j, null, 2));
  const upgraded = { ...t.ctx, version: "9.9.9", target: path.join(t.h, "newer", "memory-server.mjs") };
  assert.equal(await install({ ctx: upgraded, yes: true }), 0, t.text());
  assert.equal(readLedger(t.env.AD_ROOT).hosts.cursor.restorable, false);
  assert.equal(await uninstall({ ctx: upgraded }), 0, t.text());
  assert.ok(fs.existsSync(cursorFile(t.h)), "the file holding the user's server is not deleted");
  const after = JSON.parse(fs.readFileSync(cursorFile(t.h), "utf8"));
  assert.deepEqual(after.mcpServers.mine, { command: "mine" });
  assert.equal(after.mcpServers["agent-daemon-memory"], undefined);
});

test("review H1: a hand edit to ad's entry is kept by install and repair", async () => {
  const t = home({ claude: false, claudeDir: false, codex: false });
  await install({ ctx: t.ctx, yes: true });
  const j = JSON.parse(fs.readFileSync(cursorFile(t.h), "utf8"));
  j.mcpServers["agent-daemon-memory"].env = { MY_VAR: "1" };
  fs.writeFileSync(cursorFile(t.h), JSON.stringify(j, null, 2));
  const before = fs.readFileSync(cursorFile(t.h));
  const other = { ...t.ctx, target: path.join(t.h, "newer", "memory-server.mjs") };
  assert.equal(await install({ ctx: other, yes: true }), 1, t.text());
  assert.ok(fs.readFileSync(cursorFile(t.h)).equals(before), "the user's edit stays");
  assert.match(t.text(), /already defines agent-daemon-memory/);
});

test("review H2: an npx upgrade registers the new copy for the launcher even when every entry is unchanged", async () => {
  const t = home({ claude: false, claudeDir: false, codex: false });
  const RT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const pkg = (v) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ad-fakepkg-"));
    made.push(d);
    fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ name: "agent-daemon-memory", version: v }));
    fs.writeFileSync(path.join(d, "cli.mjs"), "// fake\n");
    fs.mkdirSync(path.join(d, "bin"));
    fs.writeFileSync(path.join(d, "bin", "hook.mjs"), "// fake\n");
    fs.mkdirSync(path.join(d, "src", "memory", "launch"), { recursive: true });
    for (const f of ["run.mjs", "dists.mjs"]) fs.copyFileSync(path.join(RT, "src", "memory", "launch", f), path.join(d, "src", "memory", "launch", f));
    return d;
  };
  const npx = (v) => makeContext({ env: t.env, home: t.h, root: t.env.AD_ROOT, resolve: () => null, out: (l) => t.lines.push(l), ask: async () => "", packageRoot: pkg(v) });
  const { currentDist } = await import("../src/memory-install/install.mjs");
  assert.equal(await install({ ctx: npx("3.2.0"), yes: true }), 0, t.text());
  assert.equal(currentDist(t.env.AD_ROOT), "3.2.0");
  // The entry starts the stable launcher, whatever the version.
  const entry = JSON.parse(fs.readFileSync(cursorFile(t.h), "utf8")).mcpServers["agent-daemon-memory"];
  assert.deepEqual(entry.args.slice(1, 3), [path.join(t.env.AD_ROOT, "memory", "launch", "run.mjs"), "serve"]);
  t.lines.length = 0;
  assert.equal(await install({ ctx: npx("3.2.1"), yes: true }), 0, t.text());
  assert.match(t.text(), /already set up/);
  assert.match(t.text(), /the launcher now starts agent-daemon-memory 3\.2\.1/);
  assert.equal(currentDist(t.env.AD_ROOT), "3.2.1");
  assert.ok(fs.existsSync(path.join(t.env.AD_ROOT, "memory", "dist", "3.2.1", "cli.mjs")));
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "memory", "pkg")), "3.1.0's package copy is no longer written");
  // Uninstalling the last host removes the launcher and the copies (nothing starts it).
  assert.equal(await uninstall({ ctx: npx("3.2.1") }), 0);
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "memory", "launch")) && !fs.existsSync(path.join(t.env.AD_ROOT, "memory", "dist")));
});

test("review H3: a config that changes while ad asks isn't written over", async () => {
  const t = home({ claude: false, claudeDir: false, codex: false, files: { ".cursor/mcp.json": "{}\n" } });
  const ctx = { ...t.ctx, ask: async () => (fs.writeFileSync(cursorFile(t.h), '{ "theirs": 1 }\n'), "y") };
  assert.equal(await install({ ctx }), 1, t.text());
  assert.match(t.text(), /changed while ad was asking/);
  assert.equal(fs.readFileSync(cursorFile(t.h), "utf8"), '{ "theirs": 1 }\n');
});

test("review M1: a Codex config with dates and times: uninstall of an edited file removes ad's block", async () => {
  const text = 'start = 1979-05-27\nat = 07:32:00\nwhen = 1979-05-27T07:32:00\n';
  const t = home({ claude: false, claudeDir: false, cursor: false, files: { ".codex/config.toml": text } });
  assert.equal(await install({ ctx: t.ctx, yes: true }), 0, t.text());
  fs.appendFileSync(codexFile(t.h), "\n# mine\n");
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  const back = fs.readFileSync(codexFile(t.h), "utf8");
  assert.ok(back.startsWith(text) && back.includes("# mine") && !back.includes("agent-daemon-memory"));
});

test("review M4: a config that isn't UTF-8 is refused; a byte restore is exact", async () => {
  const latin1 = Buffer.from('{\n  "name": "caf\xe9"\n}\n', "latin1");
  const t = home({ claude: false, claudeDir: false, codex: false });
  fs.writeFileSync(cursorFile(t.h), latin1);
  assert.equal(await install({ ctx: t.ctx, yes: true }), 1);
  assert.match(t.text(), /isn't UTF-8/);
  assert.ok(fs.readFileSync(cursorFile(t.h)).equals(latin1));
  // Installed into UTF-8, then the user saves a Latin-1 comment: uninstall refuses, bytes kept.
  const u = home({ claude: false, claudeDir: false, codex: false, files: { ".cursor/mcp.json": "{}\n" } });
  await install({ ctx: u.ctx, yes: true });
  const edited = Buffer.concat([fs.readFileSync(cursorFile(u.h)), Buffer.from("// caf\xe9\n", "latin1")]);
  fs.writeFileSync(cursorFile(u.h), edited);
  assert.equal(await uninstall({ ctx: u.ctx }), 1, u.text());
  assert.match(u.text(), /isn't UTF-8 text any more/);
  assert.ok(fs.readFileSync(cursorFile(u.h)).equals(edited));
});

test("review L1: ad's entry already in place without a ledger record is recorded, without a byte restore", async () => {
  const t = home({ claude: false, claudeDir: false, cursor: false });
  await install({ ctx: t.ctx, yes: true });
  fs.rmSync(path.join(t.env.AD_ROOT, "memory", "install-ledger.json"));
  assert.equal(await install({ ctx: t.ctx, yes: true }), 0);
  const rec = readLedger(t.env.AD_ROOT).hosts.codex;
  assert.equal(rec.restorable, false);
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.ok(!fs.readFileSync(codexFile(t.h), "utf8").includes("agent-daemon-memory"));
});
