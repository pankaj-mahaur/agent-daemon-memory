// M6 (plugin-skills-workflows 12): memory's installer and the flow plugin. A fake home (HOME, CLAUDE_CONFIG_DIR,
// CODEX_HOME, AD_ROOT all inside it) and the fake `claude` (testkit/fake-claude.mjs): the real claude and codex
// CLIs are never run, and no real host file is read. Covers the opt-in, the Claude Code and Codex round trips
// (install, upgrade, uninstall), the "only ours" guard, --purge-data, and doctor's flow rows.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "testkit", "fake-claude.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { parseFlags } = await import("../src/memory-install/cli.mjs");
const F = await import("../src/memory-install/flows-install.mjs");
const { satisfies, workflowsOff } = await import("../src/memory-install/doctor-flows.mjs");
const { PRESETS } = await import("../src/flows/paste-block.mjs");
const { filesSha } = await import("../src/memory-install/codex-skills.mjs");

const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

/** A fake home. claude: the fake CLI resolves; codex: a Codex home exists. */
function home({ claude = true, codex = false, noSetup = !claude } = {}) {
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
function withMemoryPlugin(t, version = "3.4.0") {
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
async function withCodexMemory(t) {
  const code = await install({ ctx: t.ctx, hosts: ["codex"], yes: true, noFlows: true });
  assert.ok(code === 0 || code === 2, t.text());
  assert.ok(fs.existsSync(path.join(t.env.AD_ROOT, "memory", "launch", "run.mjs")), "the launcher is there");
  t.clear();
}

/* ------------------------------------------------------------------ */
/* the opt-in                                                          */
/* ------------------------------------------------------------------ */

test("--flows and --no-flows are install flags", () => {
  assert.equal(parseFlags(["--flows"]).flows, true);
  assert.equal(parseFlags(["--no-flows"]).noFlows, true);
  assert.equal(parseFlags(["--host", "claude-code"]).flows, undefined);
});

test("a non-interactive install offers flow in one line and defaults to no: no claude plugin command runs, nothing is recorded", async () => {
  const t = home({ noSetup: true });
  withMemoryPlugin(t);
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /flow adds the \/flow:build, \/flow:fix and \/flow:critique presets \(optional\): .*install --flows/);
  assert.deepEqual(t.pluginCalls(), []);
  assert.equal(t.ledger().length, 0);
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "flows")), "no flows folder was made");
  assert.equal(t.lines.filter((l) => /flow/.test(l)).length, 1, "one line");
});

test("--no-flows asks and says nothing", async () => {
  const t = home();
  withMemoryPlugin(t);
  await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true, noFlows: true });
  assert.doesNotMatch(t.text(), /flow/);
  assert.deepEqual(t.pluginCalls(), []);
});

test("in a terminal the question defaults to no, and a y installs", async () => {
  const t = home();
  withMemoryPlugin(t);
  t.tty.on = true;
  t.answers.push("");
  await install({ ctx: t.ctx, hosts: ["claude-code"], noSetup: true });
  assert.match(t.text(), /Skipped flow/);
  assert.deepEqual(t.pluginCalls(), []);
  t.clear();
  t.answers.push("y");
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], noSetup: true });
  assert.equal(code, 0, t.text());
  assert.ok(t.installed()["flow@agent-daemon"], t.text());
});

test("--yes never answers the flow question: only --flows opts in", async () => {
  const t = home();
  withMemoryPlugin(t);
  t.tty.on = true;
  t.answers.push("y"); // would be taken if --yes asked
  await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.deepEqual(t.pluginCalls(), []);
  assert.deepEqual(t.answers, ["y"], "the question was never asked");
});

test("--dry-run writes nothing and runs no plugin command", async () => {
  const t = home();
  withMemoryPlugin(t);
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, dryRun: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /would run: claude plugin install flow@agent-daemon --scope user/);
  assert.deepEqual(t.pluginCalls(), []);
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "flows")));
});

/* ------------------------------------------------------------------ */
/* Claude Code: install, upgrade, uninstall                            */
/* ------------------------------------------------------------------ */

test("Claude Code round trip: install adds the marketplace and the plugin, upgrade updates, uninstall removes only ours", async () => {
  const t = home();
  // Memory is not there yet: flow's install pulls it in as its dependency, like /plugin install does.
  t.env.FAKE_CLAUDE_FLOW_VERSION = "3.2.0";
  let code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noFlows: false });
  assert.equal(code, 0, t.text());
  assert.deepEqual(t.pluginCalls().filter((c) => !/^list/.test(c)), ["marketplace add pankaj-mahaur/agent-daemon-memory", "install flow@agent-daemon --scope user"]);
  assert.ok(t.installed()["flow@agent-daemon"] && t.installed()["agent-daemon-memory@agent-daemon"]);
  assert.ok(t.known()["agent-daemon"]);
  assert.deepEqual(t.ledger().map((i) => [i.kind, i.preExisted]).sort(), [["marketplace", false], ["plugin", false]]);
  assert.match(t.text(), /installed \(and its dependency, the agent-daemon-memory plugin\)/);
  // The "start here" list: at most 8 commands.
  const start = t.lines.slice(t.lines.indexOf("Start here:") + 1);
  assert.ok(start.length >= 1 && start.length <= 8, `start here: ${start.length}`);
  assert.match(start.join("\n"), /\/flow:build/);
  // The install check reads errors[], and it found none.
  assert.ok(t.pluginCalls().includes("list --json"));
  assert.doesNotMatch(t.text(), /can't load it/);

  // Same version again: nothing to do, and no plugin install runs a second time.
  t.clear();
  const before = t.pluginCalls().length;
  t.env.FAKE_CLAUDE_FLOW_VERSION = t.ctx.version;
  code = await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true, noSetup: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /flow@agent-daemon 3\.2\.0 is installed|updated|3\.2\.0/);
  // An older flow than this memory: upgrade without a question (it is installed, so it is kept current).
  assert.ok(t.pluginCalls().slice(before).some((c) => c === "update flow@agent-daemon --scope user"), t.pluginCalls().join(" | "));
  assert.equal(t.installed()["flow@agent-daemon"][0].version, t.ctx.version);
  assert.match(t.text(), new RegExp(`flow@agent-daemon ${t.ctx.version.replace(/\./g, "\\.")} \\(was 3\\.2\\.0\\)`));

  // Current: a second install runs no install and no update.
  t.clear();
  const n = t.pluginCalls().length;
  await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true, noSetup: true });
  assert.deepEqual(t.pluginCalls().slice(n).filter((c) => /^(install|update|marketplace)/.test(c)), []);
  assert.match(t.text(), /is installed/);

  // Uninstall: our plugin goes; the marketplace stays because the memory plugin still lives in it.
  t.clear();
  code = await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(code, 0, t.text());
  assert.equal(t.installed()["flow@agent-daemon"], undefined, "flow is gone");
  assert.ok(t.installed()["agent-daemon-memory@agent-daemon"], "memory is the user's, and stays");
  assert.ok(t.known()["agent-daemon"], "the marketplace stays: memory still uses it");
  assert.match(t.text(), /Claude Code: flow@agent-daemon removed/);
  assert.match(t.text(), /marketplace agent-daemon kept: agent-daemon-memory@agent-daemon still uses it/);
  assert.deepEqual(t.ledger().map((i) => i.kind), ["marketplace"], "the marketplace record stays until the marketplace is really gone");
  // Memory leaves the marketplace (the user removes it): the next uninstall takes the marketplace and the record.
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  delete rec.plugins["agent-daemon-memory@agent-daemon"];
  fs.writeFileSync(f, JSON.stringify(rec));
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.deepEqual(Object.keys(t.known()), []);
  assert.equal(t.ledger().length, 0, "nothing left in flows' ledger");
});

test("the marketplace we added goes with the last plugin of it", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  // The user removes the memory plugin themselves; nothing but flow is left in the marketplace.
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  delete rec.plugins["agent-daemon-memory@agent-daemon"];
  fs.writeFileSync(f, JSON.stringify(rec));
  t.clear();
  const code = await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(code, 0, t.text());
  assert.deepEqual(Object.keys(t.installed()), []);
  assert.deepEqual(Object.keys(t.known()), [], "the marketplace flow's install added is removed");
  assert.match(t.text(), /marketplace agent-daemon removed/);
});

test("a marketplace you had stays when flow goes, even with nothing else left in it", async () => {
  const t = home();
  withMemoryPlugin(t); // the marketplace is known before flow's install
  await F.flowsInstall(t.ctx, { hosts: ["claude-code"] });
  assert.deepEqual(t.ledger().map((i) => i.kind), ["plugin"], "the marketplace was not added by flow, so it isn't recorded");
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  delete rec.plugins["agent-daemon-memory@agent-daemon"];
  fs.writeFileSync(f, JSON.stringify(rec));
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(t.installed()["flow@agent-daemon"], undefined);
  assert.ok(t.known()["agent-daemon"], "still yours");
  assert.deepEqual(t.pluginCalls().filter((c) => /^marketplace remove/.test(c)), []);
});

test("a flow plugin you had before is yours: recorded as such, kept on uninstall, never uninstalled", async () => {
  const t = home();
  withMemoryPlugin(t);
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  const installPath = path.join(t.h, ".claude", "plugins", "cache", "agent-daemon", "flow", "3.4.0");
  rec.plugins["flow@agent-daemon"] = [{ scope: "user", installPath, version: "3.4.0" }];
  fs.writeFileSync(f, JSON.stringify(rec));
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  assert.deepEqual(t.ledger().map((i) => [i.kind, i.preExisted]), [["plugin", true]]);
  assert.deepEqual(t.pluginCalls().filter((c) => /^(install|marketplace)/.test(c)), [], "no install ran");
  // Recorded as yours: a later plain install doesn't update it either, even when it is older than memory.
  rec.plugins["flow@agent-daemon"][0].version = "0.0.1";
  fs.writeFileSync(f, JSON.stringify(rec));
  await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true, noSetup: true });
  assert.deepEqual(t.pluginCalls().filter((c) => /^(install|update|marketplace)/.test(c)), [], "no update ran");
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.match(t.text(), /flow@agent-daemon kept: you had it before/);
  assert.ok(t.installed()["flow@agent-daemon"], "still installed");
  assert.deepEqual(t.pluginCalls().filter((c) => /^uninstall/.test(c)), []);
});

test("a plugin you removed in /plugin is not put back by a later install: stale record dropped, offer only", async () => {
  const t = home({ noSetup: true });
  withMemoryPlugin(t);
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.ok(t.installed()["flow@agent-daemon"]);
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  delete rec.plugins["flow@agent-daemon"]; // /plugin uninstall flow
  fs.writeFileSync(f, JSON.stringify(rec));
  fs.rmSync(t.env.FAKE_CLAUDE_LOG);
  t.clear();
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(code, 0, t.text());
  assert.deepEqual(t.pluginCalls(), [], "nothing was reinstalled");
  assert.equal(t.installed()["flow@agent-daemon"], undefined);
  assert.match(t.text(), /flow adds the \/flow:build/, "an offer line, not an install");
  assert.ok(!t.ledger().some((i) => i.kind === "plugin"), "the stale plugin record is dropped");
  // The same for a Codex folder you deleted.
  const c = home({ claude: false, codex: true });
  await withCodexMemory(c);
  await F.flowsInstall(c.ctx, { hosts: ["codex"] });
  fs.rmSync(c.codexDir("skills"), { recursive: true });
  fs.rmSync(c.codexDir("agents"), { recursive: true, force: true });
  c.clear();
  await install({ ctx: c.ctx, hosts: ["codex"], yes: true, noSetup: true });
  assert.deepEqual(flowSkills(c), [], "Codex files you deleted are not rewritten");
  assert.match(c.text(), /flow adds the \/flow:build/);
});

test("piped input without --yes never answers the flow question, and a repair never asks or installs", async () => {
  const t = home({ noSetup: true });
  withMemoryPlugin(t);
  t.answers.push("y");
  // not a terminal, no --yes: the "y" waiting on the input must not install anything
  await install({ ctx: t.ctx, hosts: ["claude-code"], noSetup: true });
  assert.deepEqual(t.pluginCalls(), []);
  assert.deepEqual(t.questions, []);
  assert.deepEqual(t.answers, ["y"]);
  // a repair in a terminal: no question, no plugin command
  t.tty.on = true;
  t.clear();
  await install({ ctx: t.ctx, hosts: ["claude-code"], noSetup: true, verb: "repair" });
  assert.deepEqual(t.pluginCalls(), []);
  assert.ok(!t.questions.some((q) => /flow/.test(q)), "no flow question");
  assert.deepEqual(t.answers, ["y"]);
  assert.doesNotMatch(t.text(), /flow adds/);
});

test("a plugin the list doesn't show is a failure, whatever the exit code said (install exited 0 and did nothing)", async () => {
  const t = home();
  withMemoryPlugin(t);
  t.env.FAKE_CLAUDE_NOOP = "install";
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.equal(code, 2, t.text());
  assert.match(t.text(), /✗ Claude Code: installing flow@agent-daemon failed \(claude plugin list --json doesn't show it\)/);
  assert.doesNotMatch(t.text(), /✓ Claude Code: flow@agent-daemon installed/);
  assert.doesNotMatch(t.text(), /Start here/);
  assert.ok(!t.ledger().some((i) => i.kind === "plugin"), "no plugin record for something that isn't there");
});

test("a list that can't be read after an install is a soft state, not 'installed'", async () => {
  const t = home();
  withMemoryPlugin(t);
  t.env.FAKE_CLAUDE_FAIL = "list";
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /was installed, but couldn't confirm that it loads \(claude plugin list exited 1\)/);
  assert.doesNotMatch(t.text(), /✓ Claude Code: flow@agent-daemon installed/);
  assert.doesNotMatch(t.text(), /Start here/);
  assert.ok(t.installed()["flow@agent-daemon"]);
});

test("a claude that hangs and ignores SIGTERM is cut off: the call resolves timedOut and the process is killed", async () => {
  const { runClaude } = await import("../src/memory-install/claude-cli.mjs");
  const code = 'process.on("SIGTERM", () => {}); console.log(process.pid); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);';
  const t0 = Date.now();
  const r = await runClaude({ cmd: process.execPath, prefix: ["-e", code] }, [], { timeoutMs: 600, killGraceMs: 200 });
  assert.equal(r.timedOut, true);
  assert.ok(Date.now() - t0 < 5000, "resolved at the timeout");
  const pid = Number(r.out.trim().split("\n")[0]);
  assert.ok(pid > 0);
  let alive = true;
  for (let i = 0; i < 40 && alive; i++) {
    try {
      process.kill(pid, 0);
      await new Promise((r2) => setTimeout(r2, 100));
    } catch {
      alive = false;
    }
  }
  assert.equal(alive, false, "SIGKILL ended it");
});

test("a list or an install that times out says so: 'timed out'", async () => {
  const t = home();
  withMemoryPlugin(t);
  t.ctx.cliTimeoutMs = 700;
  t.ctx.listTimeoutMs = 700;
  t.env.FAKE_CLAUDE_HANG = "install";
  let code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.equal(code, 2, t.text());
  assert.match(t.text(), /installing flow@agent-daemon timed out \(timed out after 0\.7 s\)/);
  assert.ok(!t.ledger().some((i) => i.kind === "plugin"));
  delete t.env.FAKE_CLAUDE_HANG;
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.ok(t.installed()["flow@agent-daemon"]);
  t.env.FAKE_CLAUDE_HANG = "list";
  t.clear();
  const rs = await rows(t, {});
  assert.match(rs.find((r) => r.code === "flows.dependency").note, /claude plugin list timed out after 0\.7 s/);
});

test("--purge-data on flows' run data takes --force while ad shares the folder, and says --host doesn't narrow it", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const flows = seedRunData(t);
  fs.mkdirSync(path.join(t.env.AD_ROOT, "engine"), { recursive: true }); // ad itself uses this folder
  t.clear();
  t.answers.push("delete flows data");
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], purgeData: true, yes: true });
  assert.match(t.text(), /Flows run data kept: ad itself uses the same folder/);
  assert.ok(fs.existsSync(path.join(flows, "runs")));
  assert.deepEqual(t.answers, ["delete flows data"], "no question was asked");
  t.clear();
  t.answers.length = 0;
  t.answers.push("delete my memory", "delete flows data");
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], purgeData: true, force: true, yes: true });
  assert.ok(t.questions.some((q) => /not narrowed by --host/.test(q)), t.questions.join("|"));
  assert.ok(!fs.existsSync(path.join(flows, "runs")), t.text() + t.questions.join("|"));
});

test("a project-scope install of flow is the user's: uninstall doesn't try to remove it or loop on it", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  rec.plugins["flow@agent-daemon"][0].scope = "project"; // the user-scope install is gone; a project one stands
  fs.writeFileSync(f, JSON.stringify(rec));
  fs.rmSync(t.env.FAKE_CLAUDE_LOG);
  t.clear();
  const code = await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(code, 0, t.text());
  assert.deepEqual(t.pluginCalls().filter((c) => /^uninstall/.test(c)), []);
  assert.ok(!t.ledger().some((i) => i.kind === "plugin"), "the record is dropped, no retry loop");
  assert.ok(t.installed()["flow@agent-daemon"], "the project install is untouched");
});

test("a flow plugin you installed yourself is left alone by a plain install: no update, no record, no offer", async () => {
  const t = home({ noSetup: true });
  withMemoryPlugin(t);
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  rec.plugins["flow@agent-daemon"] = [{ scope: "user", installPath: path.join(t.h, "x"), version: "0.0.1" }]; // older than memory: an update would run if it were ours
  fs.writeFileSync(f, JSON.stringify(rec));
  await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.deepEqual(t.pluginCalls(), []);
  assert.deepEqual(t.ledger(), []);
  assert.doesNotMatch(t.text(), /flow/);
});

test("--host narrows install: flow goes to Claude Code only, Codex gets nothing", async () => {
  const t = home({ claude: true, codex: true });
  withMemoryPlugin(t);
  await withCodexMemory(t);
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true, noSetup: true });
  assert.ok(t.installed()["flow@agent-daemon"]);
  assert.deepEqual(flowSkills(t), []);
  assert.deepEqual(flowAgents(t), []);
  assert.ok(!t.ledger().some((i) => i.host === "codex"));
});

test("a plain install keeps flow current only on the hosts where it is ours", async () => {
  const t = home({ claude: true, codex: true });
  withMemoryPlugin(t);
  await withCodexMemory(t);
  await F.flowsInstall(t.ctx, { hosts: ["claude-code"] });
  assert.ok(t.installed()["flow@agent-daemon"]);
  assert.deepEqual(flowSkills(t), []);
  t.clear();
  await install({ ctx: t.ctx, yes: true, noSetup: true });
  assert.deepEqual(flowSkills(t), [], "Codex never opted in");
  assert.match(t.text(), /flow@agent-daemon .* is installed/);
});

test("a ledger that names another plugin (stale, edited, wrong) never gets that plugin uninstalled", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const file = F.flowsLedgerFile(t.env.AD_ROOT);
  const led = read(file);
  for (const i of led.items) {
    if (i.kind === "plugin") i.locator = { id: "agent-daemon-memory@agent-daemon" };
    if (i.kind === "marketplace") i.locator = { name: "someone-elses" };
  }
  fs.writeFileSync(file, JSON.stringify(led));
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.ok(t.installed()["agent-daemon-memory@agent-daemon"], "memory stays");
  assert.ok(t.known()["agent-daemon"], "the marketplace stays");
  assert.deepEqual(t.pluginCalls().filter((c) => /^(uninstall|marketplace remove)/.test(c)), []);
});

test("a flow plugin from another marketplace is never touched, and no second flow plugin is added", async () => {
  const t = home();
  withMemoryPlugin(t);
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  rec.plugins["flow@agent-daemon-preview"] = [{ scope: "user", installPath: path.join(t.h, "x"), version: "0.1.0" }];
  fs.writeFileSync(f, JSON.stringify(rec));
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  assert.match(t.text(), /flow@agent-daemon-preview is installed already; no second flow plugin added/);
  assert.deepEqual(t.pluginCalls(), []);
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.ok(t.installed()["flow@agent-daemon-preview"]);
  assert.deepEqual(t.pluginCalls().filter((c) => /^uninstall/.test(c)), []);
});

test("an install whose plugin can't load says so from errors[], not from the exit code", async () => {
  const t = home();
  t.env.FAKE_CLAUDE_MEMORY_VERSION = "4.0.0"; // the dependency lands outside flow's range; the install still exits 0
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  assert.equal(code, 2, t.text());
  assert.match(t.text(), /flow@agent-daemon is installed but Claude Code can't load it/);
  assert.match(t.text(), /Requires "agent-daemon-memory@agent-daemon" >=3\.4\.0-0 <4, installed 4\.0\.0/);
  assert.ok(t.ledger().some((i) => i.kind === "plugin"), "it is installed, so it stays recorded and uninstall can take it back");
});

test("a failed plugin install records nothing and prints the /plugin lines", async () => {
  const t = home();
  t.env.FAKE_CLAUDE_FAIL = "install";
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  assert.equal(code, 2, t.text());
  assert.match(t.text(), /✗ Claude Code: installing flow@agent-daemon failed/);
  assert.match(t.text(), /\/plugin install flow@agent-daemon/);
  assert.equal(t.ledger().filter((i) => i.kind === "plugin").length, 0, "the plugin item was taken back");
  assert.deepEqual(t.ledger().map((i) => i.kind), ["marketplace"], "the marketplace really was added, so its record stays");
  assert.ok(t.known()["agent-daemon"]);
});

test("AD_SKIP_CLAUDE_CLI=1: no claude command runs; the /plugin lines are printed", async () => {
  const t = home();
  t.env.AD_SKIP_CLAUDE_CLI = "1";
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  assert.equal(code, 0, t.text());
  assert.deepEqual(t.pluginCalls(), []);
  assert.match(t.text(), /AD_SKIP_CLAUDE_CLI=1/);
  assert.match(t.text(), /\/plugin marketplace add pankaj-mahaur\/agent-daemon-memory/);
  assert.match(t.text(), /\/plugin install flow@agent-daemon/);
});

test("no claude on the PATH: the same lines", async () => {
  const t = home({ claude: false });
  const { code } = await F.flowsInstall(t.ctx, { hosts: ["claude-code"] });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /no `claude` on the PATH/);
  assert.match(t.text(), /\/plugin install flow@agent-daemon/);
});

test("memory without its plugin (one route per host) rules out the flow plugin: nothing is run", async () => {
  const t = home({ noSetup: true });
  // memory's own install adds its MCP entry for Claude Code (no plugin route here)
  await install({ ctx: t.ctx, hosts: ["claude-code"], noFlows: true, yes: true });
  assert.ok(t.log().some((a) => a[0] === "mcp" && a[1] === "add"), "memory took the MCP route");
  t.clear();
  const { code } = await F.flowsInstall(t.ctx, { hosts: ["claude-code"] });
  assert.equal(code, 2, "flow was asked for and not done");
  assert.match(t.text(), /flow's plugin needs memory as a plugin, and memory here uses its MCP entry/);
  assert.deepEqual(t.pluginCalls(), []);
});

test("a fresh Claude Code machine: --flows that the MCP route would block is refused first, with the way out, exit 1, nothing changed", async () => {
  const t = home({ noSetup: true }); // no plugin route: this run would add memory's MCP entry
  const code = await install({ ctx: t.ctx, hosts: ["claude-code"], yes: true, flows: true });
  assert.equal(code, 1, t.text());
  assert.match(t.text(), /flow's plugin needs memory as a plugin/);
  assert.match(t.text(), /\/plugin install agent-daemon-memory@agent-daemon/);
  assert.match(t.text(), /install --host claude-code --flows/);
  assert.match(t.text(), /--flows wasn't honoured and nothing was changed/);
  assert.deepEqual(t.log(), [], "no claude command ran, not even memory's mcp add");
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "memory", "launch")), "memory wasn't installed either");
  // --no-plugin says the same.
  const u = home();
  assert.equal(await install({ ctx: u.ctx, hosts: ["claude-code"], yes: true, flows: true, noPlugin: true }), 1);
  assert.deepEqual(u.log(), []);
  // The advice works: with memory's plugin in place the same command installs flow.
  const v = home();
  withMemoryPlugin(v);
  assert.equal(await install({ ctx: v.ctx, hosts: ["claude-code"], yes: true, flows: true, noSetup: true }), 0, v.text());
  assert.ok(v.installed()["flow@agent-daemon"]);
});

test("--flows for Claude Code and Codex with Claude Code blocked: memory runs, flow goes to Codex, exit 2", async () => {
  const t = home({ claude: true, codex: true, noSetup: true });
  const code = await install({ ctx: t.ctx, yes: true, flows: true, hosts: ["claude-code", "codex"] });
  assert.equal(code, 2, t.text());
  assert.match(t.text(), /flow's plugin needs memory as a plugin/);
  assert.ok(flowSkills(t).length > 0, "Codex got flow");
  assert.deepEqual(t.pluginCalls(), []);
});

test("an old Claude Code is refused before anything runs", async () => {
  const t = home();
  const ctx = makeContext({ env: t.env, home: t.h, root: t.env.AD_ROOT, resolve: t.ctx.resolve, out: (l) => t.lines.push(l), claudeVersion: async () => "2.1.300" });
  await F.flowsInstall(ctx, { hosts: ["claude-code"] });
  assert.match(t.text(), /Claude Code 2\.1\.300: the flow plugin's hooks need 2\.1\.314 or later/);
  assert.deepEqual(t.pluginCalls(), []);
});

test("no host here: one line, nothing else", async () => {
  const t = home({ claude: false });
  fs.rmSync(path.join(t.h, ".claude"), { recursive: true });
  const r = await F.flowsInstall(t.ctx, {});
  assert.equal(r.code, 0);
  assert.match(t.text(), /flow: no Claude Code or Codex found here; nothing added/);
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "flows")));
});

/* ------------------------------------------------------------------ */
/* Codex: skill folders and agent files                                */
/* ------------------------------------------------------------------ */

const flowSkills = (t) => (fs.existsSync(t.codexDir("skills")) ? fs.readdirSync(t.codexDir("skills")).filter((n) => /^flow-/.test(n)) : []);
const flowAgents = (t) => (fs.existsSync(t.codexDir("agents")) ? fs.readdirSync(t.codexDir("agents")).filter((n) => /^flow-/.test(n)) : []);

test("Codex round trip: install writes marked skill folders and TOML agents, upgrade re-renders, uninstall removes ours only", async () => {
  const t = home({ claude: false, codex: true });
  await withCodexMemory(t);
  // Yours, beside ours: never touched.
  fs.mkdirSync(t.codexDir("skills", "mine"), { recursive: true });
  fs.writeFileSync(t.codexDir("skills", "mine", "SKILL.md"), "mine\n");
  fs.mkdirSync(t.codexDir("agents"), { recursive: true });
  fs.writeFileSync(t.codexDir("agents", "mine.toml"), 'name = "mine"\n');

  let code = await install({ ctx: t.ctx, hosts: ["codex"], flows: true, yes: true });
  assert.equal(code, 0, t.text());
  assert.ok(flowSkills(t).length >= PRESETS.length, `skills: ${flowSkills(t)}`);
  assert.ok(flowAgents(t).length >= 1);
  for (const n of flowSkills(t)) {
    assert.ok(fs.existsSync(t.codexDir("skills", n, ".flows-skill.json")), `${n} carries flows' marker`);
    assert.ok(fs.existsSync(t.codexDir("skills", n, "SKILL.md")));
  }
  for (const n of flowAgents(t)) {
    assert.match(fs.readFileSync(t.codexDir("agents", n), "utf8"), /^# Written by agent-daemon-memory flows setup; uninstall removes it unless you change it\.\n/);
    assert.match(n, /\.toml$/);
  }
  const mine = t.ledger().filter((i) => i.host === "codex");
  assert.equal(mine.length, flowSkills(t).length + flowAgents(t).length);
  const start = t.lines.slice(t.lines.indexOf("Start here:") + 1);
  assert.ok(start.length <= 8 && start.some((l) => /\$flow-build/.test(l)), start.join("\n"));

  // Again: all current, nothing rewritten.
  t.clear();
  code = await install({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /0 written, \d+ already current, 0 kept/);

  // Upgrade: an older render of one skill and one agent (the way a previous version left them) is replaced.
  const skill = t.codexDir("skills", "flow-build");
  fs.writeFileSync(path.join(skill, "SKILL.md"), "an older version\n");
  const marker = path.join(skill, ".flows-skill.json");
  const files = [{ path: "SKILL.md", text: "an older version\n" }].concat(
    fs.readdirSync(skill, { recursive: true }).filter((f) => f !== "SKILL.md" && f !== ".flows-skill.json" && fs.statSync(path.join(skill, f)).isFile()).map((f) => ({ path: String(f).replace(/\\/g, "/"), text: fs.readFileSync(path.join(skill, f), "utf8") })),
  );
  fs.writeFileSync(marker, JSON.stringify({ ...read(marker), sha256: filesSha(files) }));
  t.clear();
  code = await install({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /1 written/);
  assert.notEqual(fs.readFileSync(path.join(skill, "SKILL.md"), "utf8"), "an older version\n");

  // You edit one skill: an upgrade and an uninstall both keep it and say so.
  fs.appendFileSync(path.join(skill, "SKILL.md"), "\nmy note\n");
  const agent = t.codexDir("agents", flowAgents(t)[0]);
  t.clear();
  await install({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.match(t.text(), /flow-build: it isn't flows', or you changed it; left as it is/);
  t.clear();
  code = await uninstall({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.equal(code, 0, t.text());
  assert.match(t.text(), /kept .*flow-build: you changed it/);
  assert.deepEqual(flowSkills(t), ["flow-build"], "only the edited skill is left");
  assert.match(fs.readFileSync(path.join(skill, "SKILL.md"), "utf8"), /my note/);
  assert.ok(!fs.existsSync(agent), "the unchanged agent file went");
  assert.deepEqual(flowAgents(t), []);
  // Yours are all still there.
  assert.equal(fs.readFileSync(t.codexDir("skills", "mine", "SKILL.md"), "utf8"), "mine\n");
  assert.equal(fs.readFileSync(t.codexDir("agents", "mine.toml"), "utf8"), 'name = "mine"\n');
  assert.equal(t.ledger().length, 0, "the ledger is empty: a kept file is yours now");
});

test("Codex: a file of our name that is not ours is never overwritten, nor removed", async () => {
  const t = home({ claude: false, codex: true });
  await withCodexMemory(t);
  fs.mkdirSync(t.codexDir("skills", "flow-fix"), { recursive: true });
  fs.writeFileSync(t.codexDir("skills", "flow-fix", "SKILL.md"), "someone else's flow-fix\n");
  fs.mkdirSync(t.codexDir("agents"), { recursive: true });
  const theirs = path.join(t.h, ".codex", "agents", "flow-planner.toml");
  fs.writeFileSync(theirs, 'name = "flow-planner"\n# not written by us\n');
  await install({ ctx: t.ctx, hosts: ["codex"], flows: true, yes: true });
  assert.match(t.text(), /kept .*flow-fix: it isn't flows', or you changed it/);
  assert.equal(fs.readFileSync(t.codexDir("skills", "flow-fix", "SKILL.md"), "utf8"), "someone else's flow-fix\n");
  assert.equal(fs.readFileSync(theirs, "utf8"), 'name = "flow-planner"\n# not written by us\n');
  await uninstall({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.equal(fs.readFileSync(t.codexDir("skills", "flow-fix", "SKILL.md"), "utf8"), "someone else's flow-fix\n");
  assert.equal(fs.readFileSync(theirs, "utf8"), 'name = "flow-planner"\n# not written by us\n');
});

test("Codex guard: identity (the marker), the skills folder, and 'you had it before' each stop a removal on their own", async () => {
  const t = home({ claude: false, codex: true });
  await withCodexMemory(t);
  await F.flowsInstall(t.ctx, { hosts: ["codex"] });
  const { upsertItem, writeLedger2, openLedger2ForWrite } = await import("../src/memory-install/ledger2.mjs");
  const file = F.flowsLedgerFile(t.env.AD_ROOT);
  const skills = t.codexDir("skills");

  // 1. A folder with ours' exact files but no marker is not ours (a copy; the marker is what says flows wrote it).
  fs.rmSync(path.join(skills, "flow-build", ".flows-skill.json"));
  // 2. A recorded folder outside the Codex skills folder, with a valid marker and matching files, is never removed.
  const elsewhere = path.join(t.h, "precious", "flow-fix");
  fs.cpSync(path.join(skills, "flow-fix"), elsewhere, { recursive: true });
  // 3. An item recorded as a thing you had before is kept even though it is unchanged and marked.
  const had = path.join(skills, "flow-critique");
  const led = read(file);
  led.items.find((i) => i.file === had).preExisted = true;
  fs.writeFileSync(file, JSON.stringify(led));
  // 4. An agent file whose first line isn't flows' marker, recorded with the sha of what is on disk.
  fs.mkdirSync(t.codexDir("agents"), { recursive: true });
  const agent = t.codexDir("agents", "flow-extra.toml");
  fs.writeFileSync(agent, 'name = "flow-extra"\n');
  const opened = openLedger2ForWrite(t.env.AD_ROOT, { file });
  const { filesSha } = await import("../src/memory-install/codex-skills.mjs");
  upsertItem(opened.ledger, { host: "codex", kind: "agent-file", file: agent, locator: { name: "flow-extra" }, value: { sha256: filesSha([{ path: "flow-extra.toml", text: 'name = "flow-extra"\n' }]) } });
  const marker = JSON.parse(fs.readFileSync(path.join(elsewhere, ".flows-skill.json"), "utf8"));
  upsertItem(opened.ledger, { host: "codex", kind: "skill-dir", file: elsewhere, locator: { name: "flow-fix" }, value: { sha256: marker.sha256 } });
  await writeLedger2(t.env.AD_ROOT, opened.ledger, { file });

  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.ok(fs.existsSync(path.join(skills, "flow-build", "SKILL.md")), "no marker: kept");
  assert.ok(fs.existsSync(path.join(elsewhere, "SKILL.md")), "outside the skills folder: kept");
  assert.ok(fs.existsSync(path.join(had, "SKILL.md")), "you had it before: kept");
  assert.ok(fs.existsSync(agent), "no marker line on the agent file: kept");
  // The others were ours and unchanged: gone.
  assert.ok(!fs.existsSync(path.join(skills, "flow-iterate")), "an ordinary flows folder went");
});

test("Codex: without memory's launcher flow isn't written (its skills run through it)", async () => {
  const t = home({ claude: false, codex: true });
  const r = await F.flowsInstall(t.ctx, { hosts: ["codex"] });
  assert.equal(r.code, 2);
  assert.match(t.text(), /launcher, which isn't installed here yet/);
  assert.ok(!fs.existsSync(t.codexDir("skills")), "nothing written");
  assert.ok(!fs.existsSync(path.join(t.env.AD_ROOT, "flows")));
});

test("Claude Code and Codex together: one install, one uninstall", async () => {
  const t = home({ claude: true, codex: true });
  withMemoryPlugin(t);
  await withCodexMemory(t);
  const r = await F.flowsInstall(t.ctx, { hosts: ["claude-code", "codex"] });
  assert.equal(r.code, 0, t.text());
  assert.deepEqual(r.states, { claude: "installed", codex: "installed" });
  assert.ok(t.installed()["flow@agent-daemon"], t.text());
  assert.ok(flowSkills(t).length > 0);
  assert.equal(t.lines.filter((l) => l === "Start here:").length, 1, "one list");
  // --host narrows an uninstall: Codex alone leaves the plugin, Claude Code alone leaves the Codex files.
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["codex"], yes: true });
  assert.ok(t.installed()["flow@agent-daemon"], "the plugin stays");
  assert.deepEqual(flowSkills(t), [], "the Codex files went");
  await withCodexMemory(t); // memory's own uninstall of the last host removed the launcher
  await F.flowsInstall(t.ctx, { hosts: ["codex"] });
  assert.ok(flowSkills(t).length > 0);
  t.clear();
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.equal(t.installed()["flow@agent-daemon"], undefined, "the plugin went");
  assert.ok(flowSkills(t).length > 0, "the Codex files stay");
  await F.flowsInstall(t.ctx, { hosts: ["claude-code"] });
  t.clear();
  await uninstall({ ctx: t.ctx, yes: true });
  assert.equal(t.installed()["flow@agent-daemon"], undefined);
  assert.deepEqual(flowSkills(t), []);
  assert.deepEqual(flowAgents(t), []);
});

/* ------------------------------------------------------------------ */
/* --purge-data                                                        */
/* ------------------------------------------------------------------ */

function seedRunData(t) {
  const flows = path.join(t.env.AD_ROOT, "flows");
  for (const [d, f] of [["runs", "repo1/run-1.json"], ["sessions", "s1.json"], ["inplace", "ip-1/record.json"], ["overlays", "o.json"]]) {
    fs.mkdirSync(path.dirname(path.join(flows, d, f)), { recursive: true });
    fs.writeFileSync(path.join(flows, d, f), "{}");
  }
  fs.writeFileSync(path.join(flows, "config.json"), "{}");
  return flows;
}

test("--purge-data removes flows' run data after a typed yes, and only that", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const flows = seedRunData(t);
  t.clear();
  // Not confirmed: kept.
  t.answers.push("", "no");
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], purgeData: true, yes: true });
  assert.match(t.text(), /Not confirmed: flows run data kept/);
  assert.ok(fs.existsSync(path.join(flows, "runs")));
  // Confirmed.
  t.clear();
  t.answers.push("delete my memory", "delete flows data");
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], purgeData: true, yes: true });
  assert.match(t.text(), /Flows run data deleted/);
  for (const d of F.RUN_DATA) assert.ok(!fs.existsSync(path.join(flows, d)), `${d} is gone`);
  assert.ok(fs.existsSync(path.join(flows, "overlays", "o.json")), "overlays are settings, not run data");
  assert.ok(fs.existsSync(path.join(flows, "config.json")), "config stays");
});

test("uninstall without --purge-data keeps run data", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const flows = seedRunData(t);
  await uninstall({ ctx: t.ctx, hosts: ["claude-code"], yes: true });
  assert.ok(fs.existsSync(path.join(flows, "runs", "repo1", "run-1.json")));
});

/* ------------------------------------------------------------------ */
/* the guard as a decision table                                       */
/* ------------------------------------------------------------------ */

test("flowsPluginDecision: ours only", () => {
  const plugin = (o = {}) => ({ kind: "plugin", preExisted: false, locator: { id: F.FLOW_ID }, ...o });
  const market = (o = {}) => ({ kind: "marketplace", preExisted: false, locator: { name: "agent-daemon" }, ...o });
  const d = F.flowsPluginDecision;
  assert.deepEqual(d(plugin(), { id: F.FLOW_ID }), { action: "remove" });
  assert.equal(d(plugin(), undefined).action, "gone");
  assert.equal(d(plugin({ preExisted: true }), { id: F.FLOW_ID }).action, "keep");
  assert.equal(d(plugin({ locator: { id: "flow@agent-daemon-preview" } }), { id: "flow@agent-daemon-preview" }).action, "keep", "another marketplace's flow");
  assert.equal(d(plugin({ locator: { id: "agent-daemon-memory@agent-daemon" } }), { id: "agent-daemon-memory@agent-daemon" }).action, "keep", "memory is never ours to remove");
  assert.equal(d(plugin(), { id: "flow@other" }).action, "keep", "the live entry must be ours too");
  assert.deepEqual(d(market(), { name: "agent-daemon" }), { action: "remove" });
  assert.equal(d(market(), { name: "agent-daemon" }, { othersFrom: ["agent-daemon-memory@agent-daemon"] }).action, "keep");
  assert.equal(d(market({ preExisted: true }), { name: "agent-daemon" }).action, "keep");
  assert.equal(d(market({ locator: { name: "mine" } }), { name: "mine" }).action, "keep", "a marketplace that isn't ours");
  assert.equal(d({ kind: "hook", locator: {} }, { x: 1 }).action, "keep", "an unknown kind is kept");
});

/* ------------------------------------------------------------------ */
/* doctor                                                              */
/* ------------------------------------------------------------------ */

async function rows(t, o = {}) {
  t.clear();
  await doctor({ ctx: t.ctx, json: true, readOnly: true, claudeVersion: async () => "2.1.337", ...o });
  const json = t.lines.find((l) => l.startsWith("["));
  return JSON.parse(json).filter((r) => /^flows\./.test(r.code));
}
const row = (rs, code) => rs.find((r) => r.code === code);

test("doctor: no flow rows when flow isn't installed", async () => {
  const t = home();
  withMemoryPlugin(t);
  assert.deepEqual(await rows(t), []);
  assert.deepEqual(t.pluginCalls(), [], "doctor ran no claude command");
});

test("doctor: installed, enabled, version matches memory, range satisfied (claude plugin list --json), workflows note, start here", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const rs = await rows(t);
  assert.equal(row(rs, "flows.installed").ok, true);
  assert.match(row(rs, "flows.installed").note, /flow@agent-daemon 3\.4\.0/);
  assert.equal(row(rs, "flows.version").ok, true);
  assert.match(row(rs, "flows.version").note, /both 3\.4\.0/);
  assert.equal(row(rs, "flows.dependency").ok, true);
  assert.match(row(rs, "flows.dependency").note, /Claude Code loads flow with no errors \(memory >=3\.4\.0-0 <4\)/);
  assert.ok(t.pluginCalls().filter((c) => c === "list --json").length >= 2, "the verdict came from claude plugin list --json");
  assert.match(row(rs, "flows.workflows").note, /aren't switched off here/);
  const start = row(rs, "flows.start");
  assert.ok(start.ok && start.note.split(",").length <= 8, start.note);
  // The text form carries the same list under "Start here".
  t.clear();
  await doctor({ ctx: t.ctx, readOnly: true, claudeVersion: async () => "2.1.337" });
  const i = t.lines.indexOf("Start here");
  assert.ok(i > 0, t.text());
  const items = t.lines.slice(i + 1).filter((l) => /^ {2}\S/.test(l));
  assert.ok(items.length >= 1 && items.length <= 8, `${items.length} commands`);
});

test("doctor: the dependency verdict comes from errors[], not from an exit code", async () => {
  const t = home();
  t.env.FAKE_CLAUDE_MEMORY_VERSION = "4.0.0";
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  const rs = await rows(t);
  const dep = row(rs, "flows.dependency");
  assert.equal(dep.ok, false);
  assert.match(dep.note, /Claude Code can't load flow: Requires "agent-daemon-memory@agent-daemon" >=3\.4\.0-0 <4, installed 4\.0\.0/);
  assert.equal(row(rs, "flows.version").ok, false, "3.4.0 vs 4.0.0");
});

test("doctor: a claude that can't be asked falls back to the plugin files (range from flow's plugin.json)", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  t.env.AD_SKIP_CLAUDE_CLI = "1";
  const n = t.log().length;
  let rs = await rows(t);
  assert.equal(t.log().length, n, "no claude command ran");
  assert.equal(row(rs, "flows.dependency").ok, true);
  assert.match(row(rs, "flows.dependency").note, /memory 3\.4\.0 satisfies >=3\.4\.0-0 <4 \(from the plugin files/);
  // memory moved out of range: the same fallback says so.
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  rec.plugins["agent-daemon-memory@agent-daemon"][0].version = "4.0.0";
  fs.writeFileSync(f, JSON.stringify(rec));
  rs = await rows(t);
  assert.equal(row(rs, "flows.dependency").ok, false);
  assert.match(row(rs, "flows.dependency").note, /memory 4\.0\.0 is outside flow's range >=3\.4\.0-0 <4/);
});

test("doctor: a flow that is turned off, a mismatched version and a missing memory plugin are advice, files gone is a failure", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  t.env.AD_SKIP_CLAUDE_CLI = "1";
  const settings = path.join(t.h, ".claude", "settings.json");
  fs.writeFileSync(settings, JSON.stringify({ enabledPlugins: { "flow@agent-daemon": false, "agent-daemon-memory@agent-daemon": true } }));
  let rs = await rows(t);
  assert.equal(row(rs, "flows.installed").ok, false);
  assert.equal(row(rs, "flows.installed").advice, true);
  assert.match(row(rs, "flows.installed").note, /turned off in Claude Code/);
  const f = path.join(t.h, ".claude", "plugins", "installed_plugins.json");
  const rec = read(f);
  rec.plugins["agent-daemon-memory@agent-daemon"][0].version = "3.3.0";
  fs.writeFileSync(f, JSON.stringify(rec));
  rs = await rows(t);
  assert.match(row(rs, "flows.version").note, /flow 3\.4\.0 but memory 3\.3\.0/);
  assert.equal(row(rs, "flows.version").advice, true);
  delete rec.plugins["agent-daemon-memory@agent-daemon"];
  fs.writeFileSync(f, JSON.stringify(rec));
  rs = await rows(t);
  assert.match(row(rs, "flows.version").note, /flow needs the agent-daemon-memory@agent-daemon plugin and it isn't installed/);
  fs.rmSync(rec.plugins["flow@agent-daemon"][0].installPath, { recursive: true, force: true });
  rs = await rows(t);
  assert.equal(row(rs, "flows.installed").ok, false);
  assert.ok(!row(rs, "flows.installed").advice);
  assert.match(row(rs, "flows.installed").note, /its files are missing/);
});

test("doctor: the workflows note is conditional on CLAUDE_CODE_DISABLE_WORKFLOWS", async () => {
  const t = home();
  await install({ ctx: t.ctx, hosts: ["claude-code"], flows: true, yes: true });
  t.env.CLAUDE_CODE_DISABLE_WORKFLOWS = "1";
  const off = row(await rows(t), "flows.workflows");
  assert.match(off.note, /workflows are off \(CLAUDE_CODE_DISABLE_WORKFLOWS is set\)/);
  assert.match(off.note, /model's discretion/);
  delete t.env.CLAUDE_CODE_DISABLE_WORKFLOWS;
  const on = row(await rows(t), "flows.workflows");
  assert.match(on.note, /aren't switched off here/);
  assert.equal(workflowsOff({ CLAUDE_CODE_DISABLE_WORKFLOWS: "1" }), true);
  assert.equal(workflowsOff({ CLAUDE_CODE_DISABLE_WORKFLOWS: "0" }), false);
  assert.equal(workflowsOff({}), false);
});

test("doctor: Codex files, version and a missing file", async () => {
  const t = home({ claude: false, codex: true });
  await withCodexMemory(t);
  await install({ ctx: t.ctx, hosts: ["codex"], flows: true, yes: true });
  let rs = await rows(t);
  assert.equal(row(rs, "flows.codex").ok, true);
  assert.match(row(rs, "flows.codex").note, new RegExp(`version ${t.ctx.version.replace(/\./g, "\\.")}`));
  assert.ok(row(rs, "flows.start"));
  fs.rmSync(t.codexDir("skills", "flow-build"), { recursive: true });
  rs = await rows(t);
  assert.equal(row(rs, "flows.codex").ok, false);
  assert.match(row(rs, "flows.codex").note, /1 of flows' \d+ Codex files are missing/);
});

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

test("startHere: at most 8 commands, every preset is described, the Codex spelling differs", () => {
  const command = (v) => `ad ${v}`;
  const c = F.startHere({ claude: true, command });
  assert.ok(c.length <= 8 && c.length >= 2);
  assert.equal(c[0].command, "/flow:next");
  assert.equal(c.at(-1).command, "ad doctor");
  assert.ok(F.startHere({ claude: false, command }).every((s, i, all) => i === all.length - 1 || s.command.startsWith("$flow-")));
  for (const p of PRESETS) assert.ok(c.some((s) => s.command === `/flow:${p}`), `${p} is in the list (M2 adds presets: raise START_CAP's room or the list's order, not the cap)`);
  assert.equal(F.START_CAP, 8);
  // M2 adds presets: the list stays at 8, the front door and doctor kept.
  const many = F.startHere({ claude: true, command, presets: [...PRESETS, "adopt-repo", "bake-off", "session", "extra-1", "extra-2"] });
  assert.equal(many.length, 8);
  assert.equal(many[0].command, "/flow:next");
  assert.equal(many.at(-1).command, "ad doctor");
});

test("parsePluginList reads the list, tolerates noise around it, and is null for a shape it doesn't know", () => {
  const list = JSON.stringify([{ id: "flow@agent-daemon", version: "3.4.0", enabled: true, errors: ['Requires "x" >=1, installed 0'] }, { id: "m@a", version: "1", errors: [{ message: "boom" }] }]);
  assert.deepEqual(F.parsePluginList(list), [{ id: "flow@agent-daemon", version: "3.4.0", enabled: true, errors: ['Requires "x" >=1, installed 0'] }, { id: "m@a", version: "1", enabled: true, errors: ["boom"] }]);
  assert.equal(F.parsePluginList(`warning: update available\n${list}\n`)?.length, 2);
  assert.equal(F.parsePluginList(JSON.stringify({ plugins: [{ id: "a@b" }] }))[0].id, "a@b");
  assert.equal(F.parsePluginList("not json"), null);
  assert.equal(F.parsePluginList("{}"), null);
});

test("satisfies reads >= < and prerelease forms", () => {
  assert.equal(satisfies("3.4.0", ">=3.4.0-0 <4"), true);
  assert.equal(satisfies("4.0.0", ">=3.4.0-0 <4"), false);
  assert.equal(satisfies(null, ">=1"), null);
  assert.equal(satisfies("1.0.0", "~1.0"), null);
});
