// M6 (plugin-skills-workflows 12): memory's installer and the flow plugin, opt-in and Claude Code round trips. Fake home and fake `claude`: the real
// claude and codex CLIs are never run (helpers in testkit/memory-install-flows-kit.mjs). Split from the old
// memory-install-flows.test.mjs so each file stays well inside the per-file budget on Windows.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PKG_VERSION, home, withMemoryPlugin, withCodexMemory, read, flowSkills, flowAgents, seedRunData, rows, row } from "../testkit/memory-install-flows-kit.mjs";

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { parseFlags } = await import("../src/memory-install/cli.mjs");
const F = await import("../src/memory-install/flows-install.mjs");
const { satisfies, workflowsOff } = await import("../src/memory-install/doctor-flows.mjs");
const { PRESETS } = await import("../src/flows/paste-block.mjs");
const { filesSha } = await import("../src/memory-install/codex-skills.mjs");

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
  const installPath = path.join(t.h, ".claude", "plugins", "cache", "agent-daemon", "flow", PKG_VERSION);
  rec.plugins["flow@agent-daemon"] = [{ scope: "user", installPath, version: PKG_VERSION }];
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

