// `install --catalog` / `--no-catalog`: the `--packs catalog` argument of the MCP entry the installer
// writes, on Claude Code without the plugin (`claude mcp add`) and Codex (config.toml). Fake homes and
// a fake `claude` (testkit/fake-claude.mjs) only; no terminal stand-ins, so it runs from any shell.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseToml } from "smol-toml";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "testkit", "fake-claude.mjs");
const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { setup } = await import("../src/memory-install/setup.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { readLedger } = await import("../src/memory-install/ledger.mjs");
const { parseFlags } = await import("../src/memory-install/cli.mjs");
const { HOSTS, packsOf } = await import("../src/memory-install/hosts.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const NAME = "agent-daemon-memory";
// A Codex config of the user's own, so uninstall has bytes to give back.
const CODEX_TEXT = 'model = "o9"\n\n[mcp_servers.other]\ncommand = "other-mcp"\n';

function fakeHome({ codexText = CODEX_TEXT } = {}) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-packs-home-"));
  made.push(h);
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(h, ".codex"), { recursive: true });
  if (codexText !== null) fs.writeFileSync(path.join(h, ".codex", "config.toml"), codexText);
  const env = {
    HOME: h, USERPROFILE: h, APPDATA: path.join(h, "AppData"), XDG_CONFIG_HOME: path.join(h, ".config"),
    CODEX_HOME: path.join(h, ".codex"), CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: path.join(h, ".agent-daemon"),
    FAKE_CLAUDE_STATE: path.join(h, "fake-claude-state.json"), FAKE_CLAUDE_LOG: path.join(h, "fake-claude.log"),
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  };
  const lines = [];
  let tty = false;
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT, viaLauncher: false, node: process.execPath,
    resolve: (name) => (name === "claude" ? { cmd: process.execPath, prefix: [SHIM], via: "env", file: SHIM } : null),
    out: (l) => lines.push(String(l)),
    ask: async () => "",
    isTTY: () => tty,
    claudeVersion: async () => "2.1.354",
    rulesExist: () => false,
    lockWaitMs: 50,
  });
  const claudeState = () => JSON.parse(fs.readFileSync(env.FAKE_CLAUDE_STATE, "utf8"));
  const t = {
    h, env, ctx, lines,
    text: () => lines.join("\n"),
    setTTY: (v) => (tty = v),
    toml: path.join(h, ".codex", "config.toml"),
    codexBytes: () => fs.readFileSync(path.join(h, ".codex", "config.toml"), "utf8"),
    codexArgs: () => parseToml(t.codexBytes()).mcp_servers?.[NAME]?.args,
    claudeState,
    claudeArgs: () => claudeState()[NAME]?.args,
    // Claude Code's add and remove calls so far.
    claudeWrites: () => (fs.existsSync(env.FAKE_CLAUDE_LOG) ? fs.readFileSync(env.FAKE_CLAUDE_LOG, "utf8") : "").split("\n").filter((l) => /"mcp","(add|remove)"/.test(l)).length,
    // A hand edit of both entries' --packs (null: the pair taken out).
    handEdit(value) {
      const edit = (args) => {
        const i = args.indexOf("--packs");
        const rest = i < 0 ? args : [...args.slice(0, i), ...args.slice(i + 2)];
        return value === null ? rest : [...rest, "--packs", value];
      };
      const reg = claudeState();
      reg[NAME].args = edit(reg[NAME].args);
      fs.writeFileSync(env.FAKE_CLAUDE_STATE, JSON.stringify(reg));
      t.writeCodexArgs(edit(t.codexArgs()));
    },
    // ad's args array rewritten where it stands (the user's own server has none).
    writeCodexArgs(args) {
      const text = t.codexBytes();
      assert.match(text, /args = \[[^\]]*\]/);
      fs.writeFileSync(t.toml, text.replace(/args = \[[^\]]*\]/, () => `args = ${JSON.stringify(args)}`));
    },
    async run(opts = {}) {
      lines.length = 0;
      return install({ ctx, hosts: ["claude-code", "codex"], yes: true, noSetup: true, ...opts });
    },
    async remove() {
      lines.length = 0;
      return uninstall({ ctx, hosts: ["claude-code", "codex"], yes: true });
    },
    async driftRows() {
      lines.length = 0;
      await doctor({ ctx, json: true, readOnly: true, cwd: h });
      return JSON.parse(lines.at(-1)).filter((c) => c.code === "entry.catalog");
    },
  };
  return t;
}
const tail = (args) => args.slice(args.indexOf("--capture") + 2);
const both = (t) => [tail(t.claudeArgs()), tail(t.codexArgs())];
const ON = ["--packs", "catalog"];

test("every host's entry builder takes the pack list; none means no --packs", () => {
  const ctx = { env: {}, home: os.tmpdir(), node: "node", target: "run.mjs", targetIsLauncher: true };
  for (const host of HOSTS) {
    assert.deepEqual(packsOf(host.entry(ctx, "tools", ["catalog"])), ["catalog"], host.id);
    assert.ok(!host.entry(ctx, "tools", []).args.includes("--packs"), host.id);
    assert.ok(!host.entry(ctx, "tools").args.includes("--packs"), host.id);
  }
  assert.ok(HOSTS.find((x) => x.id === "cursor").entry(ctx, "tools", ["catalog"]).args.includes("--project"));
  // Both spellings the server reads.
  assert.deepEqual(packsOf({ args: ["--packs=flows,catalog"] }), ["flows", "catalog"]);
});

test("the command line: --catalog and --no-catalog; neither leaves it unset", () => {
  assert.equal(parseFlags(["--catalog"]).catalog, true);
  assert.equal(parseFlags(["--no-catalog"]).catalog, false);
  assert.equal(parseFlags(["--yes"]).catalog, undefined);
});

test("round trip: --catalog, --no-catalog and uninstall", async () => {
  const t = fakeHome();
  assert.equal(await t.run(), 0, t.text());
  assert.deepEqual(both(t), [[], []], "off unless asked for");
  const plain = t.codexBytes();
  const plainClaude = t.claudeArgs();

  assert.equal(await t.run({ catalog: true }), 0, t.text());
  assert.deepEqual(both(t), [ON, ON]);
  assert.match(t.text(), /Catalog tools on \(--packs catalog\)/);
  assert.deepEqual(packsOf(readLedger(t.env.AD_ROOT).hosts.codex.entry), ["catalog"]);
  assert.deepEqual(packsOf(readLedger(t.env.AD_ROOT).hosts["claude-code"].entry), ["catalog"]);

  assert.equal(await t.run({ catalog: false }), 0, t.text());
  assert.match(t.text(), /Catalog tools off/);
  assert.equal(t.codexBytes(), plain);
  assert.deepEqual(t.claudeArgs(), plainClaude);

  assert.equal(await t.run({ catalog: true }), 0, t.text());
  assert.equal(await t.remove(), 0, t.text());
  assert.equal(t.codexBytes(), CODEX_TEXT);
  assert.deepEqual(t.claudeState(), {});
});

test("a re-run keeps the flag and changes no byte", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  const codex = t.codexBytes();
  const writes = t.claudeWrites();
  assert.deepEqual(both(t), [ON, ON]);
  for (const opts of [{}, { catalog: true }, { verb: "repair" }]) {
    assert.equal(await t.run(opts), 0, t.text());
    assert.match(t.text(), /Codex: already set up/);
    assert.match(t.text(), /Claude Code: already set up/);
    assert.equal(t.codexBytes(), codex);
    assert.equal(t.claudeWrites(), writes);
  }
});

test("setup moving Claude Code to hooks capture keeps the flag", async () => {
  const t = fakeHome();
  assert.equal(await install({ ctx: t.ctx, hosts: ["claude-code"], noPlugin: true, yes: true, catalog: true }), 2, t.text());
  assert.ok(t.claudeArgs().join(" ").endsWith("--capture tools --packs catalog"));
  t.setTTY(true);
  assert.equal(await setup({ ctx: t.ctx, hosts: ["claude-code"], noPlugin: true }), 0, t.text());
  assert.ok(t.claudeArgs().join(" ").endsWith("--capture hooks --packs catalog"), t.claudeArgs().join(" "));
});

test("another --packs value added by hand is merged, kept by --no-catalog, and leaves with the entry", async () => {
  const t = fakeHome();
  assert.equal(await t.run(), 0, t.text());
  t.handEdit("flows");
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  assert.deepEqual(both(t), [["--packs", "flows,catalog"], ["--packs", "flows,catalog"]]);
  assert.equal(await t.run({ catalog: false }), 0, t.text());
  assert.deepEqual(both(t), [["--packs", "flows"], ["--packs", "flows"]]);
  assert.equal(await t.run(), 0, t.text());
  assert.deepEqual(both(t), [["--packs", "flows"], ["--packs", "flows"]], "catalog stays off");
  assert.equal(await t.remove(), 0, t.text());
  assert.equal(t.codexBytes().includes(NAME), false);
  assert.deepEqual(parseToml(t.codexBytes()), parseToml(CODEX_TEXT));
  assert.deepEqual(t.claudeState(), {});
});

test("a hand-written order of the same packs is left as it is, recorded, and uninstalls", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  t.handEdit("catalog,flows");
  const codex = t.codexBytes();
  assert.equal(await t.run(), 0, t.text());
  assert.equal(t.codexBytes(), codex);
  assert.deepEqual(both(t), [["--packs", "catalog,flows"], ["--packs", "catalog,flows"]]);
  assert.deepEqual(packsOf(readLedger(t.env.AD_ROOT).hosts.codex.entry), ["catalog", "flows"]);
  assert.equal(await t.remove(), 0, t.text());
  assert.equal(t.codexBytes().includes(NAME), false);
});

test("doctor: silent after install; a hand-removed flag is a drift row and a re-run repairs it", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  assert.deepEqual(await t.driftRows(), []);
  t.handEdit(null);
  const rows = await t.driftRows();
  assert.deepEqual(rows.map((r) => [r.host, r.ok]), [["claude-code", false], ["codex", false]], t.text());
  assert.match(rows[0].note, /repair/);
  assert.equal(await t.run({ verb: "repair" }), 0, t.text());
  assert.deepEqual(both(t), [ON, ON]);
  assert.deepEqual(await t.driftRows(), []);
  // Turned off on purpose: not drift.
  assert.equal(await t.run({ catalog: false }), 0, t.text());
  assert.deepEqual(await t.driftRows(), []);
});

test("--no-catalog after a hand removal forgets the flag", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  t.handEdit(null);
  assert.equal(await t.run({ catalog: false }), 0, t.text());
  assert.equal(await t.run(), 0, t.text());
  assert.deepEqual(both(t), [[], []]);
  assert.deepEqual(await t.driftRows(), []);
});

test("uninstall after a hand removal of the flag still removes ad's entry", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  t.handEdit(null);
  assert.equal(await t.remove(), 0, t.text());
  assert.equal(t.codexBytes().includes(NAME), false);
  assert.deepEqual(t.claudeState(), {});
});

test("uninstall with a pack the user added: Codex keeps their entry and loses only catalog", async () => {
  const t = fakeHome();
  assert.equal(await t.run({ catalog: true }), 0, t.text());
  t.handEdit("flows,catalog");
  assert.equal(await t.remove(), 2, t.text());
  assert.deepEqual(tail(t.codexArgs()), ["--packs", "flows"]);
  assert.match(t.text(), /Codex: you added --packs flows .*only catalog/);
  const kept = t.codexBytes();
  assert.notEqual(await t.remove(), 0, "their entry is still theirs");
  assert.equal(t.codexBytes(), kept);
});

test("a JSON host (Cursor) keeps a user's pack on uninstall too, and loses only catalog", async () => {
  const t = fakeHome();
  const file = path.join(t.h, ".cursor", "mcp.json");
  fs.mkdirSync(path.dirname(file));
  assert.equal(await t.run({ hosts: ["cursor"], catalog: true }), 0, t.text());
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  const args = j.mcpServers[NAME].args;
  assert.deepEqual(args.slice(-4), ["--project", "${workspaceFolder}", "--packs", "catalog"]);
  args[args.length - 1] = "catalog,flows";
  fs.writeFileSync(file, JSON.stringify(j));
  assert.notEqual(await uninstall({ ctx: t.ctx, hosts: ["cursor"], yes: true }), 0, t.text());
  assert.deepEqual(packsOf(JSON.parse(fs.readFileSync(file, "utf8")).mcpServers[NAME]), ["flows"]);
});

test("an entry edited in any other way is still left alone", async () => {
  const t = fakeHome();
  assert.equal(await t.run(), 0, t.text());
  t.writeCodexArgs(t.codexArgs().map((a) => (a === "tools" ? "hooks" : a)));
  const edited = t.codexBytes();
  assert.match(edited, /"hooks"/);
  assert.equal(await t.run({ hosts: ["codex"], catalog: true }), 1, t.text());
  assert.match(t.text(), /won't change it/);
  assert.match(t.text(), /--packs/, "the snippet to add by hand carries the flag");
  assert.equal(t.codexBytes(), edited);
});

test("Claude Code with the plugin: --catalog and --no-catalog add no entry and name the plugin's own switch", async () => {
  const t = fakeHome();
  fs.writeFileSync(path.join(t.h, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "agent-daemon-memory@any": true } }));
  assert.equal(await t.run({ hosts: ["claude-code"], catalog: true }), 0, t.text());
  assert.equal(t.claudeWrites(), 0);
  assert.match(t.text(), /it lists the catalog tools by itself.*packs config catalog\.serve=on/);
  assert.equal(await t.run({ hosts: ["claude-code"], catalog: false }), 0, t.text());
  assert.equal(t.claudeWrites(), 0);
  assert.match(t.text(), /--no-catalog changes nothing for the Claude Code plugin.*packs config catalog\.serve=off/);
});
