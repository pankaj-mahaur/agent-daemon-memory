// M6 (plugin-skills-workflows 12): memory's installer and the flow plugin, guard table, doctor rows and helpers. Fake home and fake `claude`: the real
// claude and codex CLIs are never run (helpers in testkit/memory-install-flows-kit.mjs). Split from the old
// memory-install-flows.test.mjs so each file stays well inside the per-file budget on Windows.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PKG_VERSION, home, withMemoryPlugin, withCodexMemory, read, flowSkills, flowAgents, seedRunData, rows, row } from "../testkit/memory-install-flows-kit.mjs";

// The version a fresh install gives flow and memory: the package's own, as a pattern.
const V = PKG_VERSION.replace(/\./g, "\\.");

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { parseFlags } = await import("../src/memory-install/cli.mjs");
const F = await import("../src/memory-install/flows-install.mjs");
const { satisfies, workflowsOff } = await import("../src/memory-install/doctor-flows.mjs");
const { PRESETS } = await import("../src/flows/paste-block.mjs");
const { filesSha } = await import("../src/memory-install/codex-skills.mjs");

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
  assert.match(row(rs, "flows.installed").note, new RegExp(`flow@agent-daemon ${V}`));
  assert.equal(row(rs, "flows.version").ok, true);
  assert.match(row(rs, "flows.version").note, new RegExp(`both ${V}`));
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
  assert.match(row(rs, "flows.dependency").note, new RegExp(`memory ${V} satisfies >=3\\.4\\.0-0 <4 \\(from the plugin files`));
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
  assert.match(row(rs, "flows.version").note, new RegExp(`flow ${V} but memory 3\\.3\\.0`));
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
