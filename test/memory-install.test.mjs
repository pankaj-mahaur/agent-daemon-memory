// P5.3: the memory installer end to end, in fake homes only (HOME, USERPROFILE,
// APPDATA, XDG_CONFIG_HOME, CODEX_HOME, CLAUDE_CONFIG_DIR, AD_ROOT), with a
// fake `claude` (testkit/fake-claude.mjs). Real host configs are never read.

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

test("P5.4: VS Code (the portable Copilot file) and Gemini CLI (user settings): add, keep the rest, restore byte for byte", async () => {
  const vscodeText = '{\n  // personal servers\n  "mcpServers": {\n    "github": { "type": "stdio", "command": "gh-mcp" }\n  }\n}\n';
  const geminiText = '{\n  "theme": "Dracula",\n  "general": { "vimMode": true }\n}\n';
  const t = home({ claude: false, claudeDir: false, codex: false, cursor: false });
  fs.mkdirSync(path.join(t.h, ".copilot"));
  fs.mkdirSync(path.join(t.h, ".gemini"));
  fs.writeFileSync(path.join(t.h, ".copilot", "mcp-config.json"), vscodeText);
  fs.writeFileSync(path.join(t.h, ".gemini", "settings.json"), geminiText);
  assert.equal(await install({ ctx: t.ctx, yes: true }), 0, t.text());
  assert.match(t.text(), /Found: VS Code, Gemini CLI\./);
  const v = parseJsonc(fs.readFileSync(path.join(t.h, ".copilot", "mcp-config.json"), "utf8"));
  assert.equal(v.mcpServers["agent-daemon-memory"].type, "stdio");
  const cmd = v.mcpServers["agent-daemon-memory"].command;
  assert.ok(fs.existsSync(cmd) && !isVersionedNodePath(cmd), cmd);
  assert.ok(v.mcpServers["agent-daemon-memory"].args.includes("vscode"));
  assert.ok(v.mcpServers.github, "the user's server stays");
  assert.ok(fs.readFileSync(path.join(t.h, ".copilot", "mcp-config.json"), "utf8").includes("// personal servers"));
  const g = JSON.parse(fs.readFileSync(path.join(t.h, ".gemini", "settings.json"), "utf8"));
  assert.equal(g.theme, "Dracula");
  assert.deepEqual(g.general, { vimMode: true });
  assert.ok(g.mcpServers["agent-daemon-memory"].args.includes("gemini"));
  assert.equal(g.mcpServers["agent-daemon-memory"].type, undefined, "Gemini's entry has no type field");
  assert.deepEqual(g.mcpServers["agent-daemon-memory"].env, { AD_ROOT: t.env.AD_ROOT }, "Gemini passes servers only safe variables");
  assert.deepEqual(Object.keys(readLedger(t.env.AD_ROOT).hosts).sort(), ["gemini", "vscode"]);
  // F3: the opt-in flows skills index goes with a whole uninstall.
  const skillsIndex = path.join(t.env.AD_ROOT, "flows", "skills-index.json");
  fs.mkdirSync(path.dirname(skillsIndex), { recursive: true });
  fs.writeFileSync(skillsIndex, '{"version":1,"user":[],"projects":{}}\n');
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.match(t.text(), /markers in CLAUDE\.md or AGENTS\.md/, "uninstall says where a project's setup block stays");
  assert.equal(fs.readFileSync(path.join(t.h, ".copilot", "mcp-config.json"), "utf8"), vscodeText);
  assert.equal(fs.existsSync(skillsIndex), false, "uninstall leaves no skills index");
  assert.equal(fs.readFileSync(path.join(t.h, ".gemini", "settings.json"), "utf8"), geminiText);
});

test("P5.4: COPILOT_HOME and GEMINI_CLI_HOME move the files; VS Code is found by its user data folder too", async () => {
  const t = home({ claude: false, claudeDir: false, codex: false, cursor: false });
  t.env.COPILOT_HOME = path.join(t.h, "copilot-elsewhere");
  t.env.GEMINI_CLI_HOME = path.join(t.h, "gemini-home");
  fs.mkdirSync(path.join(t.env.GEMINI_CLI_HOME, ".gemini"), { recursive: true });
  // No ~/.copilot yet: VS Code is found by its user data folder.
  fs.mkdirSync(path.join(t.env.XDG_CONFIG_HOME, "Code - Insiders", "User"), { recursive: true });
  assert.equal(await install({ ctx: t.ctx, yes: true }), 0, t.text());
  assert.ok(fs.existsSync(path.join(t.env.COPILOT_HOME, "mcp-config.json")));
  assert.ok(fs.existsSync(path.join(t.env.GEMINI_CLI_HOME, ".gemini", "settings.json")));
  assert.ok(!fs.existsSync(path.join(t.h, ".copilot")) && !fs.existsSync(path.join(t.h, ".gemini")));
});

test("refusals leave the file untouched and print the snippet: malformed JSON, read-only, a hidden TOML entry", async () => {
  const bad = '{ "mcpServers": { ';
  const dotted = 'mcp_servers.agent-daemon-memory.command = "node"\n';
  const t = home({ claude: false, claudeDir: false, files: { ".cursor/mcp.json": bad, ".codex/config.toml": dotted } });
  assert.equal(await install({ ctx: t.ctx, yes: true }), 1, t.text());
  assert.equal(fs.readFileSync(cursorFile(t.h), "utf8"), bad);
  assert.equal(fs.readFileSync(codexFile(t.h), "utf8"), dotted);
  assert.match(t.text(), /✗ Codex: it already defines agent-daemon-memory, which ad didn't write; add this yourself:\n\[mcp_servers\]\nagent-daemon-memory = \{ command = /);
  assert.match(t.text(), /✗ Cursor: it isn't valid JSON/);
  // Read-only.
  const r = home({ claude: false, claudeDir: false, codex: false, files: { ".cursor/mcp.json": "{}\n" } });
  fs.chmodSync(cursorFile(r.h), 0o444);
  assert.equal(await install({ ctx: r.ctx, yes: true }), 1, r.text());
  assert.match(r.text(), /read-only/);
  fs.chmodSync(cursorFile(r.h), 0o644);
  assert.equal(fs.readFileSync(cursorFile(r.h), "utf8"), "{}\n");
  // One host refused, another set up: partial (2).
  const p = home({ claude: false, claudeDir: false, files: { ".codex/config.toml": dotted } });
  assert.equal(await install({ ctx: p.ctx, yes: true }), 2, p.text());
});

test("~/.claude without the claude command: the command is printed, nothing runs", async () => {
  const t = home({ claude: false, codex: false, cursor: false });
  assert.equal(await install({ ctx: t.ctx, yes: true }), 1, t.text());
  assert.match(t.text(), /the claude command isn't on PATH; add this yourself:\nclaude mcp add --transport stdio --scope user agent-daemon-memory --/);
  assert.deepEqual(t.claudeLog(), []);
});

test("--dry-run and a declined plan write nothing", async () => {
  const t = home();
  assert.equal(await install({ ctx: t.ctx, dryRun: true }), 0);
  assert.ok(!fs.existsSync(codexFile(t.h)) && !fs.existsSync(cursorFile(t.h)));
  assert.equal(t.claudeLog().filter((a) => a[1] === "add").length, 0);
  t.answers.push("n");
  assert.equal(await install({ ctx: t.ctx }), 1);
  assert.match(t.text(), /Nothing changed\./);
  assert.ok(!fs.existsSync(codexFile(t.h)));
});

test("a linked config needs an explicit yes even with --yes", { skip: process.platform === "win32" && "file symlinks need admin rights on Windows" }, async () => {
  const t = home({ claude: false, claudeDir: false, codex: false });
  const real = path.join(t.h, "dotfiles", "mcp.json");
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, "{}\n");
  fs.symlinkSync(real, cursorFile(t.h));
  t.answers.push("");
  assert.equal(await install({ ctx: t.ctx, yes: true }), 1, t.text());
  assert.match(t.text(), /It is a link to /);
  assert.equal(fs.readFileSync(real, "utf8"), "{}\n");
  t.answers.push("y");
  assert.equal(await install({ ctx: t.ctx, yes: true }), 0, t.text());
  assert.ok(fs.lstatSync(cursorFile(t.h)).isSymbolicLink(), "the link stays a link");
  assert.match(fs.readFileSync(real, "utf8"), /agent-daemon-memory/);
});

test("upgrade then uninstall puts back the bytes from before the first install", async () => {
  const original = '# mine\nmodel = "o5"\n';
  const t = home({ claude: false, claudeDir: false, cursor: false, files: { ".codex/config.toml": original } });
  await install({ ctx: t.ctx, yes: true, capture: "tools" });
  // A newer package (another target path) updates the entry.
  const ctx2 = { ...t.ctx, version: "9.9.9", target: path.join(t.h, "elsewhere", "memory-server.mjs") };
  assert.equal(await install({ ctx: ctx2, yes: true }), 0, t.text());
  const led = readLedger(t.env.AD_ROOT);
  assert.equal(led.hosts.codex.version, "9.9.9");
  assert.ok(led.hosts.codex.originalBackup, "the first install's backup is kept");
  assert.equal(await uninstall({ ctx: ctx2 }), 0, t.text());
  assert.equal(fs.readFileSync(codexFile(t.h), "utf8"), original);
});

test("a Codex home inside ad's own folder (ad's engine) is refused", async () => {
  const t = home({ claude: false, claudeDir: false, cursor: false });
  const engine = path.join(t.env.AD_ROOT, "engine");
  fs.mkdirSync(engine, { recursive: true });
  const ctx = makeContext({ env: { ...t.env, CODEX_HOME: engine }, home: t.h, root: t.env.AD_ROOT, resolve: () => null, out: (l) => t.lines.push(l), ask: async () => "" });
  assert.equal(await install({ ctx, yes: true }), 1);
  assert.match(t.text(), /ad's own engine home/);
  assert.ok(!fs.existsSync(path.join(engine, "config.toml")));
  // Through a link (a junction on Windows) too.
  const link = path.join(t.h, "codex-link");
  fs.symlinkSync(engine, link, process.platform === "win32" ? "junction" : "dir");
  const viaLink = makeContext({ env: { ...t.env, CODEX_HOME: link }, home: t.h, root: t.env.AD_ROOT, resolve: () => null, out: (l) => t.lines.push(l), ask: async () => "" });
  assert.equal(await install({ ctx: viaLink, yes: true }), 1);
  assert.ok(!fs.existsSync(path.join(engine, "config.toml")));
});
