// Install E2E: the published package, packed and installed into a temp prefix, set up
// for Claude Code and Codex in a temp HOME (with a space in it), then every entry it
// wrote is exercised for real: hooks run, the MCP server answers, record → recall,
// doctor, upgrade, uninstall. Slow (build + pack + npm install), so opt-in:
//   AD_E2E=1 node --test test/e2e/install-e2e.test.mjs
// Never touches the real ~/.claude, ~/.codex or ~/.agent-daemon: every child gets a
// temp HOME/USERPROFILE, TMP, APPDATA and no CLAUDE_*/CODEX_*/AD_* from this shell.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ENABLED = process.env.AD_E2E === "1";
const WIN = process.platform === "win32";
const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DRIVER = fileURLToPath(new URL("./driver.mjs", import.meta.url));
const NODE_DIR = path.dirname(process.execPath);
const MARKER = "agent-daemon-memory";

let work; // the temp root of this run
let pkgDir; // installed package (current version)
let binShim; // npm's bin shim for it
let pkgDir2; // the same package re-versioned, for the upgrade case
let claudeDir; // folder holding a real `claude` (install adds Claude Code's entry through `claude mcp add`)

function npm(args, cwd) {
  const r = spawnSync(WIN ? "npm.cmd" : "npm", args, { cwd, encoding: "utf8", shell: WIN, env: { ...process.env, npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false" } });
  assert.equal(r.status, 0, `npm ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

/** npm pack <dir> → installed into <prefix> → [pkgDir, binShim]. */
function packAndInstall(srcDir, name) {
  const dest = path.join(work, "packs", name);
  fs.mkdirSync(dest, { recursive: true });
  const tgz = npm(["pack", "--silent", "--pack-destination", dest], srcDir).trim().split(/\r?\n/).at(-1);
  const prefix = path.join(work, "prefix", name);
  npm(["install", "-g", "--prefix", prefix, path.join(dest, tgz)], work);
  const dir = WIN ? path.join(prefix, "node_modules", MARKER) : path.join(prefix, "lib", "node_modules", MARKER);
  const shim = WIN ? path.join(prefix, `${MARKER}.cmd`) : path.join(prefix, "bin", MARKER);
  assert.ok(fs.existsSync(path.join(dir, "dist", "cli.mjs")), `installed package at ${dir}`);
  return [dir, shim];
}

/**
 * A fresh machine: HOME with a space in it, a project folder, TMP outside HOME, and
 * an environment holding nothing of this shell's agent setup. pathDirs: the PATH the
 * host was launched with (default: node's own folder, as a terminal with a version
 * manager has; the GUI case passes none).
 */
function makeBox(label, { claudeDir, codexHome } = {}) {
  const root = path.join(work, "boxes", label);
  const home = path.join(root, "home dir");
  const project = path.join(root, "my project");
  const tmp = path.join(root, "tmp");
  for (const d of [home, project, tmp]) fs.mkdirSync(d, { recursive: true });
  // A project as a host opens it: a git repository (the server binds to it).
  const g = spawnSync("git", ["init", "-q", project], { encoding: "utf8" });
  assert.equal(g.status, 0, `git init: ${g.stderr}`);
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDE|CODEX|AD_|XDG_|npm_|NODE_OPTIONS$|NODE_TEST|PATH$|HOME$|USERPROFILE$|TMP$|TEMP$|TMPDIR$|APPDATA$|LOCALAPPDATA$|HOMEDRIVE$|HOMEPATH$)/i.test(k)) continue;
    env[k] = v;
  }
  Object.assign(env, { HOME: home, USERPROFILE: home, TMPDIR: tmp, TMP: tmp, TEMP: tmp, DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_TELEMETRY: "1" });
  if (WIN) Object.assign(env, { APPDATA: path.join(home, "AppData", "Roaming"), LOCALAPPDATA: path.join(home, "AppData", "Local") });
  const claude = claudeDir ? path.join(root, claudeDir) : path.join(home, ".claude");
  const codex = codexHome ? path.join(root, codexHome) : path.join(home, ".codex");
  if (claudeDir) env.CLAUDE_CONFIG_DIR = claude;
  if (codexHome) env.CODEX_HOME = codex;
  fs.mkdirSync(claude, { recursive: true });
  fs.mkdirSync(codex, { recursive: true });
  // .claude.json sits in CLAUDE_CONFIG_DIR when that's set, in HOME otherwise.
  const claudeJson = claudeDir ? path.join(claude, ".claude.json") : path.join(home, ".claude.json");
  return { root, home, project, tmp, env, claude, codex, claudeJson };
}

/** PATH for a child: given dirs plus what Windows needs to start a shell at all. */
function withPath(env, dirs) {
  const sys = WIN ? [path.join(process.env.SystemRoot ?? "C:\\Windows", "System32"), process.env.SystemRoot ?? "C:\\Windows"] : [];
  // An empty folder keeps PATH non-empty (an empty PATH means "the default" to some shells).
  return { ...env, PATH: [...dirs, ...sys].join(path.delimiter) };
}
// A terminal: node from the version manager and Claude Code's `claude` on PATH.
const termEnv = (box) => withPath(box.env, [NODE_DIR, claudeDir]);

/** The installed CLI as a terminal runs it. `driver` = through main() with a TTY (setup's step needs one). */
function cli(box, args, { pkg = pkgDir, tty = true, input = "n\nn\nn\nn\n" } = {}) {
  const argv = tty ? [DRIVER, pkg, "cli", ...args] : [path.join(pkg, "dist", "cli.mjs"), ...args];
  const r = spawnSync(process.execPath, argv, { cwd: box.project, env: termEnv(box), input, encoding: "utf8", timeout: 120_000 });
  return { code: r.status, out: `${r.stdout}\n${r.stderr}`, stdout: r.stdout };
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const readText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const ours = (s) => String(s).includes("run.mjs");

/** Every hook handler ad wrote in a hooks object → [{event, matcher, handler}]. */
function ourHandlers(hooks = {}) {
  const out = [];
  for (const [event, groups] of Object.entries(hooks)) for (const g of groups ?? []) for (const h of g.hooks ?? []) if (ours(`${h.command} ${(h.args ?? []).join(" ")}`)) out.push({ event, matcher: g.matcher, handler: h });
  return out;
}

const sampleEvent = (box, event) => ({
  session_id: "e2e-session-1",
  transcript_path: path.join(box.root, "transcript.jsonl"),
  cwd: box.project,
  hook_event_name: event,
  source: "startup",
  prompt: "hello from the e2e test",
  tool_name: event === "PostToolUse" ? "CronCreate" : "Bash",
  tool_input: { command: "echo hi" },
  tool_response: {},
  stop_hook_active: false,
});

/** Runs one hook handler the way its host does; → {code, stdout, stderr}. */
function runHook(box, { event, handler }, env, shellString = false) {
  const opts = { cwd: box.project, env, input: JSON.stringify(sampleEvent(box, event)), encoding: "utf8", timeout: 60_000 };
  const r = shellString ? spawnSync(handler.command, { ...opts, shell: true }) : spawnSync(handler.command, handler.args ?? [], { ...opts, shell: !handler.args });
  return { code: r.status, stdout: r.stdout ?? "", stderr: `${r.stderr ?? ""}${r.error ? ` ${r.error.message}` : ""}` };
}

function assertHookOk(r, what) {
  assert.equal(r.code, 0, `${what} exited ${r.code}: ${r.stderr}`);
  const s = r.stdout.trim();
  if (s) assert.doesNotThrow(() => JSON.parse(s), `${what} printed non-JSON: ${s.slice(0, 300)}`);
}

/** A line-JSON-RPC client over a spawned MCP server's stdio. */
function mcpClient(command, args, { env, cwd }) {
  const child = spawn(command, args, { env, cwd, stdio: ["pipe", "pipe", "pipe"] });
  let buf = "";
  let err = "";
  const waiting = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      if (m.id != null && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      }
    }
  });
  child.stderr.on("data", (d) => (err += d));
  let next = 1;
  const request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = next++;
      const t = setTimeout(() => reject(new Error(`MCP ${method} timed out; stderr: ${err.slice(-1500)}`)), 30_000);
      waiting.set(id, (m) => {
        clearTimeout(t);
        if (m.error) reject(new Error(`MCP ${method}: ${JSON.stringify(m.error)}`));
        else resolve(m.result);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const notify = (method, params = {}) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  const close = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", resolve);
      child.stdin.end();
      setTimeout(() => child.kill(), 5_000).unref();
    });
  return { request, notify, close, stderr: () => err };
}

const toolText = (res) => (res?.content ?? []).map((c) => c.text ?? "").join("\n");

/**
 * initialize + tools/list through the entry a host would start; with `record`, the
 * record tool saves `marker`; then recall must find `marker` (recorded here or by the
 * other host: one store, one project).
 */
async function exerciseMcp(box, entry, env, marker, { record = false } = {}) {
  const c = mcpClient(entry.command, entry.args ?? [], { env: { ...env, ...(entry.env ?? {}) }, cwd: box.project });
  try {
    const init = await c.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
    assert.equal(init.serverInfo?.name, MARKER);
    c.notify("notifications/initialized");
    const names = (await c.request("tools/list")).tools.map((t) => t.name);
    for (const t of ["memory_search", "memory_recent", "memory_get"]) assert.ok(names.includes(t), `tools/list lacks ${t}: ${names}`);
    if (record) {
      assert.ok(names.includes("memory_record_learning"), `record tools off here: ${names}`);
      const rec = await c.request("tools/call", { name: "memory_record_learning", arguments: { text: `Run the ${marker} suite before every release`, kind: "gotcha" } });
      assert.ok(!rec.isError, `record failed: ${toolText(rec)}`);
    }
    const found = toolText(await c.request("tools/call", { name: "memory_search", arguments: { query: marker } })) + toolText(await c.request("tools/call", { name: "memory_recent", arguments: { limit: 20 } }));
    assert.ok(found.includes(marker), `recall didn't find ${marker}:\n${found.slice(0, 1500)}`);
    return names;
  } finally {
    await c.close();
  }
}

/** What Codex does when you trust ad's hooks in /hooks: hashes into [hooks.state] of config.toml. */
function trustCodexHooks(box, pkg = pkgDir) {
  const r = spawnSync(process.execPath, [DRIVER, pkg, "trust"], { cwd: box.project, env: termEnv(box), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  assert.ok(rows.length >= (WIN ? 2 : 3), `codex trust rows: ${r.stdout}`);
  const cfg = path.join(box.codex, "config.toml");
  let text = readText(cfg);
  for (const { key, hash } of rows) {
    assert.ok(!key.includes("'"), key);
    text += `\n[hooks.state.'${key}']\ntrusted_hash = "${hash}"\n`;
  }
  fs.writeFileSync(cfg, text);
}

/** Unrelated entries a user already has; uninstall must leave them exactly. */
function seedUserEntries(box) {
  const sh = { type: "command", command: "echo user-hook" };
  fs.writeFileSync(box.claudeJson, JSON.stringify({ numStartups: 3, mcpServers: { "user-server": { type: "stdio", command: "user-mcp", args: ["--x"] } } }, null, 2));
  fs.writeFileSync(path.join(box.claude, "settings.json"), JSON.stringify({ model: "opus", hooks: { UserPromptSubmit: [{ hooks: [sh] }], Stop: [{ hooks: [sh] }] }, env: { USER_VAR: "1" } }, null, 2));
  fs.writeFileSync(path.join(box.codex, "config.toml"), 'model = "gpt-5"\n\n[mcp_servers.user-server]\ncommand = "user-mcp"\nargs = ["--x"]\n');
  fs.writeFileSync(path.join(box.codex, "hooks.json"), JSON.stringify({ hooks: { SessionStart: [{ hooks: [sh] }] } }, null, 2));
}

function assertUserEntries(box) {
  const cj = readJson(box.claudeJson);
  assert.equal(cj.numStartups, 3);
  assert.deepEqual(cj.mcpServers["user-server"], { type: "stdio", command: "user-mcp", args: ["--x"] });
  const st = readJson(path.join(box.claude, "settings.json"));
  assert.equal(st.model, "opus");
  assert.equal(st.env.USER_VAR, "1");
  assert.ok(st.hooks.UserPromptSubmit.some((g) => g.hooks.some((h) => h.command === "echo user-hook")));
  assert.ok(st.hooks.Stop.some((g) => g.hooks.some((h) => h.command === "echo user-hook")));
  const toml = readText(path.join(box.codex, "config.toml"));
  assert.match(toml, /model = "gpt-5"/);
  assert.match(toml, /user-mcp/);
  const hj = readJson(path.join(box.codex, "hooks.json"));
  assert.ok(hj.hooks.SessionStart.some((g) => g.hooks.some((h) => h.command === "echo user-hook")));
}

/** → {claude: {mcp, hooks}, codex: {mcp, hooks}} as written in the host files. */
function readEntries(box) {
  const cj = fs.existsSync(box.claudeJson) ? readJson(box.claudeJson) : {};
  const st = fs.existsSync(path.join(box.claude, "settings.json")) ? readJson(path.join(box.claude, "settings.json")) : {};
  const toml = readText(path.join(box.codex, "config.toml"));
  const hj = fs.existsSync(path.join(box.codex, "hooks.json")) ? readJson(path.join(box.codex, "hooks.json")) : {};
  return {
    claude: { mcp: cj.mcpServers?.[MARKER], hooks: ourHandlers(st.hooks), marker: st.env?.AD_TOOL_SHELL },
    codex: { mcp: codexMcp(toml), hooks: ourHandlers(hj.hooks), toml },
  };
}

/** The [mcp_servers] entry for us, parsed with the installed package's own TOML parser. */
function codexMcp(toml) {
  if (!toml) return undefined;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { parse } from ${JSON.stringify(pathToFileURL(path.join(pkgDir, "node_modules", "smol-toml", "dist", "index.js")).href)}; let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.stringify(parse(s))));`], { input: toml, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).mcp_servers?.[MARKER];
}

/** The whole fresh-install check, shared by the environment cases. */
async function installAndExercise(box, label) {
  const r = cli(box, ["install", "--host", "claude-code", "--host", "codex", "--yes", "--no-plugin"]);
  assert.equal(r.code, 0, `install exited ${r.code}:\n${r.out}`);
  const e = readEntries(box);
  assert.ok(e.claude.mcp, `no Claude MCP entry in ${box.claudeJson}:\n${r.out}`);
  assert.ok(e.codex.mcp, `no Codex MCP entry in ${box.codex}/config.toml:\n${r.out}`);
  const claudeEvents = new Set(e.claude.hooks.map((h) => h.event));
  for (const ev of ["SessionStart", "UserPromptSubmit", "PreToolUse"]) assert.ok(claudeEvents.has(ev), `Claude ${ev} hook missing`);
  const codexEvents = new Set(e.codex.hooks.map((h) => h.event));
  // Codex on Windows: tool.before arrives with the first rule (each hook there starts a shell).
  for (const ev of ["SessionStart", "UserPromptSubmit", ...(WIN ? [] : ["PreToolUse"])]) assert.ok(codexEvents.has(ev), `Codex ${ev} hook missing`);
  assert.equal(e.claude.marker, "1");
  assert.match(e.codex.toml, /AD_TOOL_SHELL/);
  // Hosts run hooks with the PATH they were started with.
  const hostEnv = termEnv(box);
  for (const h of e.claude.hooks) assertHookOk(runHook(box, h, hostEnv), `${label} Claude ${h.event} hook`);
  for (const h of e.codex.hooks) assertHookOk(runHook(box, h, hostEnv, true), `${label} Codex ${h.event} hook`);
  // Codex captures through the record tools; Claude Code (its hooks capture) recalls the same store.
  await exerciseMcp(box, e.codex.mcp, hostEnv, `e2e-${label}-mark`, { record: true });
  const claudeTools = await exerciseMcp(box, e.claude.mcp, hostEnv, `e2e-${label}-mark`);
  assert.ok(!claudeTools.includes("memory_record_learning"), "Claude Code: hooks and record tools both capture");
  trustCodexHooks(box);
  const d = cli(box, ["doctor"], { tty: false });
  assert.equal(d.code, 0, `doctor exited ${d.code}:\n${d.out}`);
  return e;
}

function uninstallAndCheck(box) {
  const u = cli(box, ["uninstall", "--yes"]);
  assert.equal(u.code, 0, `uninstall exited ${u.code}:\n${u.out}`);
  const e = readEntries(box);
  assert.equal(e.claude.mcp, undefined, "Claude MCP entry left behind");
  assert.equal(e.codex.mcp, undefined, "Codex MCP entry left behind");
  assert.deepEqual(e.claude.hooks, [], "Claude hooks left behind");
  assert.deepEqual(e.codex.hooks, [], "Codex hooks left behind");
  assert.equal(e.claude.marker, undefined, "AD_TOOL_SHELL left in Claude settings");
  assert.doesNotMatch(e.codex.toml, /AD_TOOL_SHELL/, "AD_TOOL_SHELL left in Codex config");
  assert.ok(!fs.existsSync(path.join(box.codex, "skills", `${MARKER}-recall`)), "Codex skills left behind");
}

describe("install e2e (packed package, temp HOME)", { skip: !ENABLED && "set AD_E2E=1 to run", timeout: 15 * 60_000 }, () => {
  before(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), "adm-e2e-"));
    const b = spawnSync(process.execPath, [path.join(REPO, "scripts", "build-memory-package.mjs")], { cwd: REPO, encoding: "utf8" });
    assert.equal(b.status, 0, `build failed:\n${b.stdout}\n${b.stderr}`);
    // Claude Code itself: AD_E2E_CLAUDE_BIN, or installed here (no login needed for `claude mcp`).
    if (process.env.AD_E2E_CLAUDE_BIN) claudeDir = path.dirname(process.env.AD_E2E_CLAUDE_BIN);
    else {
      const p = path.join(work, "prefix", "claude-code");
      npm(["install", "-g", "--prefix", p, "@anthropic-ai/claude-code"], work);
      claudeDir = WIN ? p : path.join(p, "bin");
    }
    [pkgDir, binShim] = packAndInstall(path.join(REPO, "package"), "v1");
    // The upgrade: the same package under a higher version.
    const src2 = path.join(work, "pkg-v2");
    fs.cpSync(path.join(REPO, "package"), src2, { recursive: true });
    for (const f of [path.join(src2, "package.json"), path.join(src2, "dist", "package.json")]) {
      const pj = readJson(f);
      pj.version = pj.version.replace(/-.*$/, "").replace(/\d+$/, (n) => String(Number(n) + 1));
      fs.writeFileSync(f, JSON.stringify(pj, null, 2));
    }
    pkgDir2 = packAndInstall(src2, "v2")[0];
  });
  after(() => {
    if (work && !process.env.AD_E2E_KEEP) fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  });

  it("npm's bin shim starts the CLI", () => {
    const r = spawnSync(binShim, ["help"], { encoding: "utf8", shell: WIN, env: withPath(process.env, [NODE_DIR]) });
    assert.match(`${r.stdout}${r.stderr}`, /install/);
  });

  it("fresh install → hooks run, MCP answers, record → recall, doctor, uninstall keeps user entries", async () => {
    const box = makeBox("fresh");
    seedUserEntries(box);
    await installAndExercise(box, "fresh");
    assertUserEntries(box);
    uninstallAndCheck(box);
    assertUserEntries(box);
  });

  it("Omarchy agent account: CLAUDE_CONFIG_DIR and CODEX_HOME set", async () => {
    const box = makeBox("custom-dirs", { claudeDir: "claude cfg", codexHome: "codex home" });
    await installAndExercise(box, "dirs");
    assert.ok(!fs.existsSync(path.join(box.home, ".claude", "settings.json")), "wrote ~/.claude/settings.json despite CLAUDE_CONFIG_DIR");
    assert.ok(!fs.existsSync(path.join(box.home, ".codex", "config.toml")), "wrote ~/.codex/config.toml despite CODEX_HOME");
    uninstallAndCheck(box);
  });

  it("upgrade over an existing install keeps one entry each and a working setup", async () => {
    const box = makeBox("upgrade");
    seedUserEntries(box);
    const before = await installAndExercise(box, "v1");
    const r = cli(box, ["install", "--host", "claude-code", "--host", "codex", "--yes", "--no-plugin"], { pkg: pkgDir2 });
    assert.equal(r.code, 0, `upgrade install exited ${r.code}:\n${r.out}`);
    const e = readEntries(box);
    assert.equal(e.claude.hooks.length, before.claude.hooks.length, "Claude hooks duplicated on upgrade");
    assert.equal(e.codex.hooks.length, before.codex.hooks.length, "Codex hooks duplicated on upgrade");
    const hostEnv = termEnv(box);
    for (const h of e.claude.hooks) assertHookOk(runHook(box, h, hostEnv), `upgraded Claude ${h.event} hook`);
    for (const h of e.codex.hooks) assertHookOk(runHook(box, h, hostEnv, true), `upgraded Codex ${h.event} hook`);
    await exerciseMcp(box, e.codex.mcp, hostEnv, "e2e-v2-mark", { record: true });
    await exerciseMcp(box, e.claude.mcp, hostEnv, "e2e-v2-mark");
    const v2 = readJson(path.join(pkgDir2, "package.json")).version;
    const d = cli(box, ["doctor"], { pkg: pkgDir2, tty: false });
    assert.equal(d.code, 0, `doctor after upgrade exited ${d.code}:\n${d.out}`);
    assert.ok(fs.existsSync(path.join(box.home, ".agent-daemon", "memory", "dist", v2)), `no ${v2} copy after upgrade`);
    uninstallAndCheck(box);
    assertUserEntries(box);
  });

  // A host started from the desktop (GUI) gets the session's PATH, not the shell's:
  // no version manager, so `node` itself may not be on it.
  // Open: the hooks start a bare `node` (the MCP entries use node's full path); lane A4's
  // node-path work writes the full path there too. Drop the todo when that lands.
  it("host started without node on PATH (GUI launch) still runs the hooks and the server", { todo: "hooks start a bare node: fixed by the node-path change" }, async () => {
    const box = makeBox("gui-path");
    const r = cli(box, ["install", "--host", "claude-code", "--host", "codex", "--yes", "--no-plugin"]);
    assert.equal(r.code, 0, r.out);
    const e = readEntries(box);
    const empty = path.join(box.root, "empty-bin");
    fs.mkdirSync(empty, { recursive: true });
    const guiEnv = withPath(box.env, [empty]);
    await exerciseMcp(box, e.codex.mcp, guiEnv, "e2e-gui-mark", { record: true });
    await exerciseMcp(box, e.claude.mcp, guiEnv, "e2e-gui-mark");
    const failed = [];
    for (const h of e.claude.hooks) if (runHook(box, h, guiEnv).code !== 0) failed.push(`Claude ${h.event}`);
    for (const h of e.codex.hooks) if (runHook(box, h, guiEnv, true).code !== 0) failed.push(`Codex ${h.event}`);
    assert.deepEqual(failed, [], `hooks fail without node on PATH (they start a bare "node"): ${failed.join(", ")}`);
  });
});
