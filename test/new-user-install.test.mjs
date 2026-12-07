// New-user install fixes (lane F2): hosts found only on PATH (POSIX), engines enforced
// before any write, a dry run writes nothing, and uninstall removes the empty
// config.toml and skills folder ad created. Temp homes only.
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

test("doctor flags node.path when Claude Code is here but node isn't on PATH", async () => {
  const { doctor } = await import("../src/memory-install/doctor.mjs");
  const t = homeCtx();
  t.ctx.resolve = (n) => (n === "claude" ? { cmd: "/x/claude" } : null);
  await doctor({ ctx: t.ctx, readOnly: true, json: true }).catch(() => {});
  assert.match(t.text(), /node\.path|node isn't on PATH/);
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
