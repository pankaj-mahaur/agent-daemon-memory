// The new-user walkthrough's fixes: one Claude Code route, repair of ad's own entry
// whose Node path moved, and the package doctor's own hook-script advice. Fake homes only.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseToml } from "smol-toml";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "testkit", "fake-claude.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { scriptRow } = await import("../src/hooks/hook-doctor.mjs");

function home({ claude = true, codex = false, noSetup = false, node } = {}) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-docs-reality-"));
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
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT, node,
    resolve: (name) => (name === "claude" && claude ? { cmd: process.execPath, prefix: [SHIM], via: "env", file: SHIM } : null),
    out: (l) => lines.push(String(l)),
    ask: async () => "",
    isTTY: () => false,
    noSetup,
  });
  const claudeLog = () => (fs.existsSync(env.FAKE_CLAUDE_LOG) ? fs.readFileSync(env.FAKE_CLAUDE_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { h, env, ctx, lines, text: () => lines.join("\n"), claudeLog };
}

test("Claude Code's plugin route: install adds no server of its own (one route per host)", async () => {
  const t = home();
  await install({ ctx: t.ctx, yes: true, hosts: ["claude-code"] });
  assert.equal(t.claudeLog().filter((a) => a[1] === "add").length, 0, t.text());
  assert.match(t.text(), /the plugin \(the \/plugin lines below\) brings the memory server and the hooks/);
  assert.match(t.text(), /\/plugin install agent-daemon-memory@agent-daemon/);
  assert.doesNotMatch(t.text(), /capture uses the record tools/);
});

test("--no-plugin, --capture tools and --no-setup still add Claude Code's server", async () => {
  for (const opts of [{ noPlugin: true }, { capture: "tools" }]) {
    const t = home();
    await install({ ctx: t.ctx, yes: true, hosts: ["claude-code"], ...opts });
    assert.equal(t.claudeLog().filter((a) => a[1] === "add").length, 1, t.text());
  }
  const t = home({ noSetup: true });
  assert.equal(await install({ ctx: t.ctx, yes: true, hosts: ["claude-code"] }), 0, t.text());
  assert.equal(t.claudeLog().filter((a) => a[1] === "add").length, 1, t.text());
});

test("repair fixes ad's own Codex entry whose Node path became a versioned one (no doctor/repair loop)", async () => {
  const good = process.execPath;
  const t = home({ claude: false, codex: true, noSetup: true, node: good });
  assert.equal(await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" }), 0, t.text());
  const file = path.join(t.h, ".codex", "config.toml");
  const versioned = path.join(t.h, ".local", "share", "mise", "installs", "node", "22.16.0", "bin", "node");
  const text = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, text.split(JSON.stringify(good).slice(1, -1)).join(versioned).split(`'${good}'`).join(`'${versioned}'`));
  assert.equal(parseToml(fs.readFileSync(file, "utf8")).mcp_servers["agent-daemon-memory"].command, versioned);
  t.lines.length = 0;
  assert.equal(await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" }), 0, t.text());
  assert.doesNotMatch(t.text(), /didn't write/);
  assert.equal(parseToml(fs.readFileSync(file, "utf8")).mcp_servers["agent-daemon-memory"].command, good);
});

test("repair still keeps a hand edit beyond the Node path", async () => {
  const good = process.execPath;
  const t = home({ claude: false, codex: true, noSetup: true, node: good });
  await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" });
  const file = path.join(t.h, ".codex", "config.toml");
  const versioned = path.join(t.h, ".local", "share", "mise", "installs", "node", "22.16.0", "bin", "node");
  const edited = fs.readFileSync(file, "utf8").split(`'${good}'`).join(`'${versioned}'`).split(JSON.stringify(good).slice(1, -1)).join(versioned).replace(/(["'])tools\1/, "$1hooks$1");
  fs.writeFileSync(file, edited);
  assert.notEqual(await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" }), 0, t.text());
  assert.equal(fs.readFileSync(file, "utf8"), edited);
});

test("the package doctor's hook-script row gives its own command and doesn't fail on a copy that may go", () => {
  const script = path.join(os.tmpdir(), "x", "memory", "launch", "run.mjs");
  const transient = () => "a temporary folder";
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, "");
  made.push(path.join(os.tmpdir(), "x"));
  const hooks = { UserPromptSubmit: [{ hooks: [{ type: "command", command: `node "${script}" hook prompt.submit --host claude-code` }] }] };
  const own = scriptRow([{ name: "settings.json", hooks }], script, { transient, fix: "npx -y agent-daemon-memory@3.2.0 repair" });
  assert.equal(own.ok, true);
  assert.match(own.note, /npx -y agent-daemon-memory@3\.2\.0 repair/);
  assert.doesNotMatch(own.note, /ad init/);
  const ad = scriptRow([{ name: "settings.json", hooks }], script, { transient });
  assert.equal(ad.ok, false);
  assert.match(ad.note, /ad init/);
});

test("uninstall --host claude-code, then install on the plugin route turns the host back on", async () => {
  const { readDists, distsFile } = await import("../src/memory/launch/dists.mjs");
  const t = home({ codex: true });
  t.ctx.viaLauncher = true;
  await install({ ctx: t.ctx, yes: true, hosts: ["claude-code"], noPlugin: true });
  await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools", noSetup: true });
  await uninstall({ ctx: t.ctx, yes: true, hosts: ["claude-code"] });
  const f = distsFile(t.env.AD_ROOT);
  assert.ok(readDists(f).disabledHosts.includes("claude-code"));
  await install({ ctx: t.ctx, yes: true, hosts: ["claude-code"] });
  assert.ok(!readDists(f).disabledHosts.includes("claude-code"), t.text());
});

test("an entry pasted by hand (no record ad wrote it) is not taken over for a moved Node path", async () => {
  const good = process.execPath;
  const t = home({ claude: false, codex: true, noSetup: true, node: good });
  await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" });
  const file = path.join(t.h, ".codex", "config.toml");
  const pasted = fs.readFileSync(file, "utf8");
  await uninstall({ ctx: t.ctx, yes: true, hosts: ["codex"] });
  fs.rmSync(t.env.AD_ROOT, { recursive: true, force: true });
  const versioned = path.join(t.h, ".nvm", "versions", "node", "v22.16.0", "bin", "node");
  const text = "# mine\n" + pasted.split(`'${good}'`).join(`'${versioned}'`).split(JSON.stringify(good).slice(1, -1)).join(versioned);
  fs.writeFileSync(file, text);
  assert.notEqual(await install({ ctx: t.ctx, yes: true, hosts: ["codex"], capture: "tools" }), 0, t.text());
  assert.equal(fs.readFileSync(file, "utf8"), text);
});

test("ad init's own hook routes keep ad's advice and fail, even from the package doctor", () => {
  const script = path.join(os.tmpdir(), "x", "bin", "hook.mjs");
  const hooks = { UserPromptSubmit: [{ hooks: [{ type: "command", command: `node "${script}" prompt.submit` }] }] };
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, "");
  made.push(path.join(os.tmpdir(), "x"));
  const row = scriptRow([{ name: "settings.json", hooks }], script, { transient: () => "a temporary folder", fix: "npx -y agent-daemon-memory@3.2.0 repair" });
  assert.equal(row.ok, false, row.note);
  assert.match(row.note, /ad init/);
});
