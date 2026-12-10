// Shared helpers for the memory-install-flows test files (claude / codex / doctor). A fake home (HOME,
// CLAUDE_CONFIG_DIR, CODEX_HOME, AD_ROOT all inside it) and the fake `claude` (testkit/fake-claude.mjs).
// Importing this registers the cleanup of every fake home made, in the importing test file.

import { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeContext, install } from "../src/memory-install/install.mjs";
import { doctor } from "../src/memory-install/doctor.mjs";

/** The package's own version: the "current" a fixture means, so a release bump needs no edit here. */
export const PKG_VERSION = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../package/package.json", import.meta.url)), "utf8")).version;
import * as F from "../src/memory-install/flows-install.mjs";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

export const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

/** A fake home. claude: the fake CLI resolves; codex: a Codex home exists. */
export function home({ claude = true, codex = false, noSetup = !claude } = {}) {
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-flows-install-")));
  made.push(h);
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  if (codex) fs.mkdirSync(path.join(h, ".codex"), { recursive: true });
  const env = {
    HOME: h, USERPROFILE: h, APPDATA: path.join(h, "AppData"), XDG_CONFIG_HOME: path.join(h, ".config"),
    CODEX_HOME: path.join(h, ".codex"), CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: path.join(h, ".agent-daemon"),
    FAKE_CLAUDE_STATE: path.join(h, "fake-claude-state.json"), FAKE_CLAUDE_LOG: path.join(h, "fake-claude.log"),
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  };
  const lines = [];
  const answers = [];
  const questions = [];
  const tty = { on: false };
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT,
    resolve: (name) => (name === "claude" && claude ? { cmd: process.execPath, prefix: [SHIM], via: "env", file: SHIM } : null),
    out: (l) => lines.push(String(l)),
    ask: async (q) => {
      questions.push(String(q));
      return answers.shift() ?? "";
    },
    isTTY: () => tty.on,
    claudeVersion: async () => "2.1.337",
    noSetup,
  });
  const t = {
    h, env, ctx, lines, answers, questions, tty,
    text: () => lines.join("\n"),
    clear: () => (lines.length = 0),
    log: () => (fs.existsSync(env.FAKE_CLAUDE_LOG) ? fs.readFileSync(env.FAKE_CLAUDE_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []),
    pluginCalls: () => t.log().filter((a) => a[0] === "plugin").map((a) => a.slice(1).join(" ")),
    installed: () => read(path.join(h, ".claude", "plugins", "installed_plugins.json")).plugins,
    known: () => read(path.join(h, ".claude", "plugins", "known_marketplaces.json")),
    ledger: () => (fs.existsSync(F.flowsLedgerFile(env.AD_ROOT)) ? read(F.flowsLedgerFile(env.AD_ROOT)).items : []),
    codexDir: (...p) => path.join(h, ".codex", ...p),
  };
  return t;
}

/** Memory on the plugin route for Claude Code: the memory plugin is recorded and enabled, as /plugin install leaves it. */
export function withMemoryPlugin(t, version = PKG_VERSION) {
  const dir = path.join(t.h, ".claude");
  const installPath = path.join(dir, "plugins", "cache", "agent-daemon", "agent-daemon-memory", version);
  fs.mkdirSync(path.join(installPath, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(installPath, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "agent-daemon-memory", version }));
  fs.mkdirSync(path.join(dir, "plugins"), { recursive: true });
  fs.writeFileSync(path.join(dir, "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "agent-daemon-memory@agent-daemon": [{ scope: "user", installPath, version }] } }));
  fs.writeFileSync(path.join(dir, "plugins", "known_marketplaces.json"), JSON.stringify({ "agent-daemon": { source: { source: "github", repo: "pankaj-mahaur/agent-daemon-memory" } } }));
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ enabledPlugins: { "agent-daemon-memory@agent-daemon": true } }));
}

/** Codex's launcher, the way memory's own install leaves it. */
export async function withCodexMemory(t) {
  const code = await install({ ctx: t.ctx, hosts: ["codex"], yes: true, noFlows: true });
  assert.ok(code === 0 || code === 2, t.text());
  assert.ok(fs.existsSync(path.join(t.env.AD_ROOT, "memory", "launch", "run.mjs")), "the launcher is there");
  t.clear();
}

export const flowSkills = (t) => (fs.existsSync(t.codexDir("skills")) ? fs.readdirSync(t.codexDir("skills")).filter((n) => /^flow-/.test(n)) : []);

export const flowAgents = (t) => (fs.existsSync(t.codexDir("agents")) ? fs.readdirSync(t.codexDir("agents")).filter((n) => /^flow-/.test(n)) : []);

export function seedRunData(t) {
  const flows = path.join(t.env.AD_ROOT, "flows");
  for (const [d, f] of [["runs", "repo1/run-1.json"], ["sessions", "s1.json"], ["inplace", "ip-1/record.json"], ["overlays", "o.json"]]) {
    fs.mkdirSync(path.dirname(path.join(flows, d, f)), { recursive: true });
    fs.writeFileSync(path.join(flows, d, f), "{}");
  }
  fs.writeFileSync(path.join(flows, "config.json"), "{}");
  return flows;
}

export async function rows(t, o = {}) {
  t.clear();
  await doctor({ ctx: t.ctx, json: true, readOnly: true, claudeVersion: async () => "2.1.337", ...o });
  const json = t.lines.find((l) => l.startsWith("["));
  return JSON.parse(json).filter((r) => /^flows\./.test(r.code));
}

export const row = (rs, code) => rs.find((r) => r.code === code);
