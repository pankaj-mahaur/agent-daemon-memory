// New-user install fixes (lane F2): hosts found only on PATH (POSIX), engines enforced
// before any write, a dry run writes nothing, and uninstall removes the empty
// config.toml and skills folder ad created. Temp homes only.
import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const S = await import("../src/memory-install/setup.mjs");
const { findOnPath } = await import("../src/safe-spawn.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ad-new-user-"));
  made.push(d);
  return d;
};
const posix = process.platform !== "win32";

test("findOnPath: an executable file on an absolute PATH entry only", { skip: !posix }, () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "codex"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(path.join(d, "plain"), "x", { mode: 0o644 });
  fs.mkdirSync(path.join(d, "dir"));
  const env = { PATH: `relative:${d}` };
  assert.equal(findOnPath("codex", { env }), path.join(d, "codex"));
  assert.equal(findOnPath("plain", { env }), null);
  assert.equal(findOnPath("dir", { env }), null);
  assert.equal(findOnPath("codex", { env: { PATH: "relative" } }), null);
});

test("POSIX: a host whose command isn't on PATH isn't found (makeContext's resolve)", { skip: !posix }, () => {
  const h = tmp();
  const ctx = makeContext({ env: { HOME: h, PATH: h }, home: h, root: path.join(h, ".agent-daemon"), out: () => {} });
  assert.equal(ctx.resolve("codex"), null);
  assert.equal(ctx.resolve("claude"), null);
  fs.writeFileSync(path.join(h, "codex"), "#!/bin/sh\n", { mode: 0o755 });
  assert.ok(ctx.resolve("codex"));
});

function homeCtx({ codexDir = true } = {}) {
  const h = tmp();
  if (codexDir) fs.mkdirSync(path.join(h, ".codex"));
  const root = path.join(h, ".agent-daemon");
  const lines = [];
  const env = { HOME: h, USERPROFILE: h, CODEX_HOME: path.join(h, ".codex"), CLAUDE_CONFIG_DIR: path.join(h, ".claude-none"), AD_ROOT: root, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const ctx = makeContext({
    env, home: h, root, viaLauncher: false, node: "node", resolve: () => null, out: (l) => lines.push(String(l)), ask: async () => "",
    isTTY: () => true, claudeVersion: async () => "2.1.319", rulesExist: () => false, confirmReview: async () => false, lockWaitMs: 50,
  });
  return { h, ctx, lines, text: () => lines.join("\n") };
}
const tree = (h) => fs.readdirSync(h, { recursive: true }).sort();

test("install refuses a Node older than engines before writing anything", async () => {
  const t = homeCtx();
  const before = tree(t.h);
  assert.equal(await install({ ctx: t.ctx, yes: true, nodeVersion: "22.12.0" }), 1);
  assert.match(t.text(), /needs Node >=22\.16; this is Node 22\.12\.0/);
  assert.deepEqual(tree(t.h), before);
});

test("install --dry-run writes nothing, not even the locks folder", async () => {
  const t = homeCtx();
  const before = tree(t.h);
  await install({ ctx: t.ctx, yes: true, dryRun: true });
  assert.match(t.text(), /Dry run: nothing written/);
  assert.deepEqual(tree(t.h), before);
});

test("uninstall removes the config.toml and skills folder ad created once they are empty", async () => {
  const t = homeCtx();
  assert.notEqual(await install({ ctx: t.ctx, yes: true, hosts: ["codex"], noSetup: true }), 1, t.text());
  assert.notEqual(await S.setup({ ctx: t.ctx, hosts: ["codex"] }), 1, t.text());
  assert.ok(fs.existsSync(path.join(t.h, ".codex", "skills")), t.text());
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.equal(fs.existsSync(path.join(t.h, ".codex", "config.toml")), false, t.text());
  assert.equal(fs.existsSync(path.join(t.h, ".codex", "skills")), false, t.text());
});

test("uninstall keeps a skills folder and config.toml that were there before", async () => {
  const t = homeCtx();
  fs.mkdirSync(path.join(t.h, ".codex", "skills"));
  fs.writeFileSync(path.join(t.h, ".codex", "config.toml"), "");
  await install({ ctx: t.ctx, yes: true, hosts: ["codex"], noSetup: true });
  await S.setup({ ctx: t.ctx, hosts: ["codex"] });
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.ok(fs.existsSync(path.join(t.h, ".codex", "skills")));
  assert.ok(fs.existsSync(path.join(t.h, ".codex", "config.toml")));
});

const enablePlugin = (t) => {
  fs.mkdirSync(path.join(t.h, ".claude-none"), { recursive: true });
  fs.writeFileSync(path.join(t.h, ".claude-none", "settings.json"), JSON.stringify({ enabledPlugins: { "agent-daemon-memory@agent-daemon": true } }));
};
const doctorLines = async (t, opts = {}) => {
  const { doctor } = await import("../src/memory-install/doctor.mjs");
  const code = await doctor({ ctx: t.ctx, readOnly: true, ...opts });
  return { code, nodeLine: t.lines.find((l) => /node\.path/.test(l)) ?? null };
};

test("doctor: node.path is advice, only when the Claude Code plugin is enabled", async () => {
  const off = homeCtx();
  off.ctx.resolve = () => null;
  assert.equal((await doctorLines(off)).nodeLine, null, "no plugin: no node.path row");
  const t = homeCtx();
  enablePlugin(t);
  t.ctx.resolve = () => null;
  const r = await doctorLines(t);
  assert.match(r.nodeLine, /^! node\.path: the Claude Code plugin starts `node` from PATH, and this shell's PATH has none/);
  const ok = homeCtx();
  enablePlugin(ok);
  ok.ctx.resolve = (n) => (n === "node" ? { cmd: "/usr/bin/node", file: "/usr/bin/node" } : null);
  assert.match((await doctorLines(ok, { nodeVersionOf: () => "22.20.0" })).nodeLine, /^✓ node\.path: .*\/usr\/bin\/node \(22\.20\.0\); a host started from the desktop may see another PATH/);
});

test("doctor: on Windows, Codex's bare-node fallback reports the PATH node's version and warns below engines", async () => {
  const t = homeCtx();
  fs.mkdirSync(t.ctx.root, { recursive: true });
  const { writeLedger } = await import("../src/memory-install/ledger.mjs");
  await writeLedger(t.ctx.root, { schemaVersion: 1, hosts: { codex: { file: path.join(t.h, ".codex", "config.toml"), capture: "tools" } } });
  Object.defineProperty(t.ctx, "node", { get: () => "C:\\Program Files\\nodejs\\node.exe" });
  t.ctx.resolve = (n) => (n === "node" ? { cmd: "C:\\old\\node.exe", file: "C:\\old\\node.exe" } : null);
  const r = await doctorLines(t, { platform: "win32", nodeVersionOf: () => "20.11.0" });
  assert.match(r.nodeLine, /^! node\.path: Codex's hooks start `node` from PATH: C:\\old\\node\.exe is 20\.11\.0, below >=22\.16/);
});

test("claudeHasAdHooks reads CLAUDE_CONFIG_DIR (an Omarchy agent account), so a re-install keeps capture on hooks", async () => {
  const { claudeHasAdHooks, HOSTS } = await import("../src/memory-install/hosts.mjs");
  const h = tmp();
  const acct = path.join(h, "acct-claude");
  fs.mkdirSync(acct);
  fs.writeFileSync(path.join(acct, "settings.json"), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "ad hook user-prompt-extract" }] }] } }));
  const env = { CLAUDE_CONFIG_DIR: acct };
  assert.equal(claudeHasAdHooks(h), false);
  assert.equal(claudeHasAdHooks(h, env), true);
  assert.equal(HOSTS[0].defaultCapture({ home: h, env }), "hooks");
  assert.deepEqual(HOSTS[0].detect({ home: h, env, resolve: () => null }), { found: true, manualOnly: true, why: "the claude command isn't on PATH" });
});

test("doctor: the Claude Code plugin counts as set up (no 'No hosts set up yet')", async () => {
  const off = homeCtx();
  await doctorLines(off);
  assert.match(off.text(), /No hosts set up yet/);
  const t = homeCtx();
  enablePlugin(t);
  await doctorLines(t);
  assert.doesNotMatch(t.text(), /No hosts set up yet/);
});
