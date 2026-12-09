// M6 (plugin-skills-workflows 12): memory's installer and the flow plugin, Codex skill folders and agent files. Fake home and fake `claude`: the real
// claude and codex CLIs are never run (helpers in testkit/memory-install-flows-kit.mjs). Split from the old
// memory-install-flows.test.mjs so each file stays well inside the per-file budget on Windows.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { home, withMemoryPlugin, withCodexMemory, read, flowSkills, flowAgents, seedRunData, rows, row } from "../testkit/memory-install-flows-kit.mjs";

const { makeContext, install, uninstall } = await import("../src/memory-install/install.mjs");
const { doctor } = await import("../src/memory-install/doctor.mjs");
const { parseFlags } = await import("../src/memory-install/cli.mjs");
const F = await import("../src/memory-install/flows-install.mjs");
const { satisfies, workflowsOff } = await import("../src/memory-install/doctor-flows.mjs");
const { PRESETS } = await import("../src/flows/paste-block.mjs");
const { filesSha } = await import("../src/memory-install/codex-skills.mjs");

/* ------------------------------------------------------------------ */
/* Codex: skill folders and agent files                                */
/* ------------------------------------------------------------------ */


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

