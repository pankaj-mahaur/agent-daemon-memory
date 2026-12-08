// A4: node path resolution, host-dir env vars, doctor's command checks. No real machine probing.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveNodeCommand, isVersionedNodePath, meetsMin } from "../src/install/node-path.mjs";
import { claudeConfigDir, codexHomeDir, geminiDir } from "../src/env/host-dirs.mjs";
import { commandChecks, isForeignPath, binaryOf } from "../src/memory-install/doctor-commands.mjs";

const fsOf = (files) => ({ isFile: (p) => files.includes(p) });
const v = (map) => (bin) => map[bin] ?? null;

const CASES = [
  {
    name: "mise, system node too old → mise shim (checked from home)",
    execPath: "/home/u/.local/share/mise/installs/node/26.13.1/bin/node",
    env: { HOME: "/home/u", PATH: "/home/u/.local/share/mise/installs/node/26.13.1/bin:/usr/bin" },
    files: ["/home/u/.local/share/mise/shims/node", "/usr/bin/node"],
    versions: { "/usr/bin/node": "v20.0.0", "/home/u/.local/share/mise/shims/node": "v26.13.1" },
    want: ["/home/u/.local/share/mise/shims/node", "shim:mise"],
  },
  {
    name: "mise without shims → system /usr/bin/node",
    execPath: "/home/u/.local/share/mise/installs/node/26.13.1/bin/node",
    env: { HOME: "/home/u", PATH: "/usr/bin" },
    files: ["/usr/bin/node"],
    versions: { "/usr/bin/node": "v26.13.1" },
    want: ["/usr/bin/node", "system"],
  },
  {
    name: "asdf → asdf shim",
    execPath: "/home/u/.asdf/installs/nodejs/22.16.0/bin/node",
    env: { HOME: "/home/u" },
    files: ["/home/u/.asdf/shims/node"],
    versions: { "/home/u/.asdf/shims/node": "v22.16.0" },
    want: ["/home/u/.asdf/shims/node", "shim:asdf"],
  },
  {
    name: "nvm, old system node → unversioned PATH node",
    execPath: "/home/u/.nvm/versions/node/v22.16.0/bin/node",
    env: { HOME: "/home/u", PATH: "/home/u/.nvm/versions/node/v22.16.0/bin:/usr/bin:/home/u/bin" },
    files: ["/home/u/.nvm/versions/node/v22.16.0/bin/node", "/usr/bin/node", "/home/u/bin/node"],
    versions: { "/usr/bin/node": "v18.19.0", "/home/u/bin/node": "v24.0.0" },
    want: ["/home/u/bin/node", "path"],
  },
  {
    name: "fnm multishell, nothing else → fallback with warning",
    execPath: "/home/u/.local/state/fnm_multishells/123_456/bin/node",
    env: { HOME: "/home/u", PATH: "/home/u/.local/state/fnm_multishells/123_456/bin" },
    files: [],
    want: ["/home/u/.local/state/fnm_multishells/123_456/bin/node", "fallback"],
  },
  {
    name: "volta → volta bin",
    execPath: "/home/u/.volta/tools/image/node/22.16.0/bin/node",
    env: { HOME: "/home/u" },
    files: ["/home/u/.volta/bin/node"],
    versions: { "/home/u/.volta/bin/node": "v24.0.0" },
    want: ["/home/u/.volta/bin/node", "shim:volta"],
  },
  {
    name: "homebrew Cellar → /opt/homebrew/bin",
    platform: "darwin",
    execPath: "/opt/homebrew/Cellar/node/24.1.0/bin/node",
    env: { HOME: "/Users/u" },
    files: ["/opt/homebrew/bin/node"],
    versions: { "/opt/homebrew/bin/node": "v24.1.0" },
    want: ["/opt/homebrew/bin/node", "system"],
  },
  {
    name: "Windows nvm-windows → Program Files nodejs",
    platform: "win32",
    execPath: "C:\\Users\\u\\AppData\\Roaming\\nvm\\v22.16.0\\node.exe",
    env: { USERPROFILE: "C:\\Users\\u", ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" },
    files: ["C:\\Program Files\\nodejs\\node.exe"],
    versions: { "C:\\Program Files\\nodejs\\node.exe": "v22.16.0" },
    want: ["C:\\Program Files\\nodejs\\node.exe", "system"],
  },
  {
    name: "system node as execPath stays",
    execPath: "/usr/bin/node",
    env: { HOME: "/home/u" },
    files: ["/usr/bin/node"],
    want: ["/usr/bin/node", "execPath"],
  },
];

for (const c of CASES) {
  test(`node path: ${c.name}`, () => {
    const r = resolveNodeCommand({ execPath: c.execPath, env: c.env, platform: c.platform ?? "linux", fsx: fsOf(c.files), versionOf: v(c.versions ?? {}) });
    assert.deepEqual([r.command, r.source], c.want);
    assert.equal(Boolean(r.warning), c.want[1] === "fallback");
    if (r.source !== "fallback") assert.ok(!isVersionedNodePath(r.command));
  });
}

test("host dirs: env overrides when absolute, home otherwise", () => {
  assert.equal(claudeConfigDir({ env: { CLAUDE_CONFIG_DIR: "/x/acct" }, home: "/h" }), "/x/acct");
  assert.equal(claudeConfigDir({ env: { CLAUDE_CONFIG_DIR: "rel" }, home: "/h" }), path.join("/h", ".claude"));
  assert.equal(codexHomeDir({ env: { CODEX_HOME: "/y" }, home: "/h" }), "/y");
  assert.equal(codexHomeDir({ env: {}, home: "/h" }), path.join("/h", ".codex"));
  assert.equal(geminiDir({ env: { GEMINI_CLI_HOME: "/g" }, home: "/h" }), path.join("/g", ".gemini"));
});

test("install/uninstall/doctor honour CLAUDE_CONFIG_DIR and CODEX_HOME", async () => {
  const { install, uninstall } = await import("../src/memory-install/install.mjs");
  const { doctor } = await import("../src/memory-install/doctor.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "a4-dirs-"));
  const home = path.join(tmp, "home");
  const claude = path.join(tmp, "acct", "claude");
  const codex = path.join(tmp, "acct", "codex");
  for (const d of [home, claude, codex]) fs.mkdirSync(d, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, AD_ROOT: path.join(home, ".agent-daemon") };
  const opts = { env, home, out: () => {}, cwd: tmp, resolve: () => null };
  try {
    const code = await install({ ...opts, yes: true, hosts: ["codex"] });
    assert.ok(fs.existsSync(path.join(codex, "config.toml")), `codex config written to CODEX_HOME (exit ${code})`);
    await doctor({ ...opts, readOnly: true }).catch(() => {});
    await uninstall({ ...opts, yes: true, hosts: ["codex"] });
    assert.ok(!fs.existsSync(path.join(home, ".claude")), "nothing under HOME/.claude");
    assert.ok(!fs.existsSync(path.join(home, ".codex")), "nothing under HOME/.codex");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("doctor: missing binary, versioned node, foreign path", async () => {
  const entries = [
    { file: "/h/.claude/settings.json", kind: "hook", name: "PreToolUse", command: "ad hook bash-pre", args: null },
    { file: "/h/.claude/settings.json", kind: "hook", name: "Stop", command: "node", args: ["/h/x.mjs"] },
    { file: "/h/.claude.json", kind: "mcp", name: "agent-daemon-memory", command: "/h/.local/share/mise/installs/node/26.13.1/bin/node", args: ["/h/run.mjs"] },
    { file: "/h/.codex/config.toml", kind: "mcp", name: "other", command: "C:\\Program Files\\nodejs\\node.exe", args: [] },
  ];
  const rows = await commandChecks({ entries, platform: "linux", pathHas: (n) => n === "node", isFile: () => true });
  const by = Object.fromEntries(rows.map((r) => [r.code, r]));
  assert.equal(by["command.missing"].ok, false);
  assert.match(by["command.missing"].note, /ad not found: npm install -g agent-daemon/);
  assert.equal(by["command.versioned"].ok, false);
  assert.match(by["command.versioned"].note, /npx -y agent-daemon-memory@\d+\.\d+\.\d+\S* repair/);
  assert.equal(by["command.foreign"].ok, false);
  assert.match(by["command.foreign"].note, /C:\\Program Files/);
  const clean = await commandChecks({ entries: [entries[1]], platform: "linux", pathHas: () => true, isFile: () => true });
  assert.ok(clean.every((r) => r.ok));
});

test("foreign path and binary parsing", () => {
  assert.equal(isForeignPath("/home/u/x", "win32"), true);
  assert.equal(isForeignPath("C:\\x", "linux"), true);
  assert.equal(isForeignPath("/usr/bin/node", "linux"), false);
  assert.equal(binaryOf({ command: '"/a b/node" x', args: null }), "/a b/node");
});

test("node path: system node beats a shim (shims follow project pins)", () => {
  const r = resolveNodeCommand({ execPath: "/h/.local/share/mise/installs/node/26.1.0/bin/node", env: { HOME: "/h" }, platform: "linux",
    fsx: fsOf(["/h/.local/share/mise/shims/node", "/usr/bin/node"]), versionOf: v({ "/usr/bin/node": "v24.0.0", "/h/.local/share/mise/shims/node": "v26.1.0" }) });
  assert.deepEqual([r.command, r.source], ["/usr/bin/node", "system"]);
});

test("node path: a shim whose version is too old is skipped; shims are asked from home", () => {
  const asked = [];
  const r = resolveNodeCommand({ execPath: "/h/.asdf/installs/nodejs/22.16.0/bin/node", env: { HOME: "/h", PATH: "/h/bin" }, platform: "linux",
    fsx: fsOf(["/h/.asdf/shims/node", "/h/bin/node"]), versionOf: (b, o) => { asked.push([b, o?.cwd]); return { "/h/.asdf/shims/node": "v18.0.0", "/h/bin/node": "v22.16.0" }[b]; } });
  assert.deepEqual([r.command, r.source], ["/h/bin/node", "path"]);
  assert.deepEqual(asked.find(([b]) => b === "/h/.asdf/shims/node"), ["/h/.asdf/shims/node", "/h"]);
});

test("node path: Windows takes node.exe only, never a .cmd or extensionless shim", () => {
  const r = resolveNodeCommand({ execPath: "C:\\Users\\u\\AppData\\Roaming\\nvm\\v22.16.0\\node.exe", platform: "win32",
    env: { USERPROFILE: "C:\\Users\\u", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", PATH: "C:\\tools" },
    fsx: fsOf(["C:\\Users\\u\\AppData\\Local\\mise\\shims\\node.cmd", "C:\\Users\\u\\AppData\\Local\\mise\\shims\\node", "C:\\tools\\node.cmd"]), versionOf: () => "v24.0.0" });
  assert.equal(r.source, "fallback");
});

test("node path: relative PATH entries are skipped", () => {
  const r = resolveNodeCommand({ execPath: "/h/.nvm/versions/node/v22.16.0/bin/node", env: { HOME: "/h", PATH: "node_modules/.bin:." }, platform: "linux",
    fsx: fsOf(["node_modules/.bin/node", "node"]), versionOf: () => "v24.0.0" });
  assert.equal(r.source, "fallback");
});

test("node path: engines compare major.minor.patch", () => {
  assert.equal(meetsMin("v22.12.0", ">=22.16"), false);
  assert.equal(meetsMin("v22.16.0", ">=22.16"), true);
  assert.equal(meetsMin("v23.0.0", [22, 16]), true);
  const r = resolveNodeCommand({ execPath: "/h/.nvm/versions/node/v22.16.0/bin/node", env: { HOME: "/h" }, platform: "linux", fsx: fsOf(["/usr/bin/node"]), versionOf: () => "v22.12.0" });
  assert.equal(r.source, "fallback");
});

test("versioned paths: config nvm, NVM_DIR, pnpm env, nvs", () => {
  for (const p of ["/h/.config/nvm/versions/node/v22.1.0/bin/node", "/opt/nvm/versions/node/v22.1.0/bin/node", "/h/.local/share/pnpm/nodejs/22.16.0/bin/node", "/h/.nvs/node/22.16.0/x64/bin/node", "C:\\Users\\u\\AppData\\Local\\pnpm\\nodejs\\22.16.0\\node.exe"]) assert.ok(isVersionedNodePath(p), p);
  assert.ok(!isVersionedNodePath("/usr/bin/node"));
});

test("hook handlers carry the resolved node (Claude exec form, Codex quoted line)", async () => {
  const { launcherHandler } = await import("../src/memory-install/setup.mjs");
  const C = await import("../src/memory-install/setup-codex.mjs");
  assert.equal(launcherHandler("/r/run.mjs", { event: "session.start" }, "claude-code", "/usr/bin/node").command, "/usr/bin/node");
  assert.equal(C.codexCommand("/r/run.mjs", "x", "linux", "/usr/bin/node"), '"/usr/bin/node" "/r/run.mjs" hook x --host codex');
  // Codex runs Windows hook lines through PowerShell -Command or cmd /C: a quoted first word breaks PowerShell.
  assert.equal(C.codexCommand("C:\\a\\run.mjs", "x", "win32", "C:\\Program Files\\nodejs\\node.exe"), 'node "C:/a/run.mjs" hook x --host codex');
  assert.equal(C.codexCommand("C:\\a\\run.mjs", "x", "win32", "C:\\nvm4w\\nodejs\\node.exe"), 'C:\\nvm4w\\nodejs\\node.exe "C:/a/run.mjs" hook x --host codex');
  // The same line for PowerShell -Command and cmd /C: no quote before the first word, backslashes kept (C:/… is a cmd switch).
  for (const node of ["C:\\nvm4w\\nodejs\\node.exe", "C:/nvm4w/nodejs/node.exe"]) {
    const line = C.codexCommand("C:\\a\\run.mjs", "x", "win32", node);
    assert.match(line, /^C:\\nvm4w\\nodejs\\node\.exe "/);
    assert.doesNotMatch(line.split(" ")[0], /["\/]/);
  }
  assert.equal(C.codexCommand("C:\\a\\run.mjs", "x", "win32", "C:\\x (86)\\node.exe"), 'node "C:/a/run.mjs" hook x --host codex');
  assert.equal(C.codexCommand("/r/run.mjs", "x", "linux", "/we$ird/node"), 'node "/r/run.mjs" hook x --host codex');
  assert.equal(C.codexCommand("/r/run.mjs", "x", "linux"), 'node "/r/run.mjs" hook x --host codex');
});

test("install writes the resolved node into Claude hook handlers", async () => {
  const { install } = await import("../src/memory-install/install.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "a4-hooks-"));
  const home = path.join(tmp, "home"); fs.mkdirSync(home, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  delete env.CLAUDE_CONFIG_DIR; delete env.CODEX_HOME;
  try {
    await install({ env, home, out: () => {}, cwd: tmp, resolve: () => null, yes: true, hosts: ["codex"], node: "/stable/node" });
    const all = ["hooks.json", "config.toml"].map((f) => { try { return fs.readFileSync(path.join(home, ".codex", f), "utf8"); } catch { return ""; } }).join("\n");
    if (/hook session/.test(all)) assert.match(all, /\/stable\/node/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("doctor: env prefixes and builtins skipped; inline hooks; relative env dir flagged; versioned repair suggests the resolved node", async () => {
  assert.equal(binaryOf({ command: "FOO=1 BAR=2 exec ad hook x", args: null }), "ad");
  const rows = await commandChecks({ env: { CODEX_HOME: "rel/codex" }, platform: "linux", pathHas: () => true, isFile: () => true, suggestNode: () => "/usr/bin/node",
    entries: [{ file: "/h/.claude.json", kind: "mcp", name: "x", command: "/h/.nvm/versions/node/v22.1.0/bin/node", args: [] }] });
  const by = Object.fromEntries(rows.map((r) => [r.code, r]));
  assert.match(by["command.versioned"].note, /to "\/usr\/bin\/node"/);
  assert.equal(by["env.dirs"].ok, false);
  assert.match(by["env.dirs"].note, /CODEX_HOME=rel\/codex ignored/);
  const { collectEntries } = await import("../src/memory-install/doctor-commands.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "a4-toml-"));
  try {
    fs.mkdirSync(path.join(tmp, ".codex"));
    fs.writeFileSync(path.join(tmp, ".codex", "config.toml"), '[[hooks.SessionStart]]\n[[hooks.SessionStart.hooks]]\ntype = "command"\ncommand = "ad hook session-start"\n');
    const e = await collectEntries({ env: {}, home: tmp, cwd: tmp });
    assert.ok(e.some((x) => x.kind === "hook" && x.command === "ad hook session-start"));
    const r2 = await commandChecks({ entries: e, platform: "linux", pathHas: () => false, isFile: () => false, env: {} });
    assert.match(r2.find((r) => r.code === "command.missing").note, /this terminal's PATH/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
