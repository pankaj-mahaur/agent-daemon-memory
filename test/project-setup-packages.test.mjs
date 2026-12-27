// Project setup in the built host packages: Claude Code's memory skill carries it, no other host's
// does, and the plugin's own server/packs.mjs plans and applies the block. No test seams: temp homes only.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const { build, NAME } = await import("../scripts/build-host-packages.mjs");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-setup-pkg-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const { built } = build({ out: path.join(TMP, "out"), targets: ["claude-code", "agent-plugin", "cursor", "gemini"] });
const CC_PLUGIN = path.join(built["claude-code"], "plugins", NAME);
const AP = built["agent-plugin"];
const CURSOR = built.cursor;
const GEMINI = built.gemini;

const memorySkill = (root) => fs.readFileSync(path.join(root, "skills", NAME, "SKILL.md"), "utf8");
const descriptionOf = (skill) => JSON.parse(/^description: (".*")\r?$/m.exec(skill)[1]);

test("project setup is in Claude Code's memory skill only, and no description passes 500 characters", () => {
  const claude = memorySkill(CC_PLUGIN);
  assert.match(claude, /^## Set up, update or remove this plugin in a project$/m);
  assert.doesNotMatch(claude, /project-apply|npx -y [a-z-]+ packs/, "the write is printed by the command, never allowed in advance");
  assert.ok(descriptionOf(claude).indexOf("set up") < 60, "the trigger survives a trimmed listing");
  for (const root of [AP, CURSOR, GEMINI]) {
    const skill = memorySkill(root);
    assert.doesNotMatch(skill, /CLAUDE_PLUGIN_ROOT|CLAUDE\.md|project-setup|allowed-tools|Set up, update or remove/, root);
    assert.ok(descriptionOf(skill).startsWith("Use when the memory_* tools"), skill.slice(0, 200));
    assert.ok(descriptionOf(skill).length <= 500);
  }
  assert.ok(descriptionOf(claude).length <= 500, `${descriptionOf(claude).length}`);
  assert.match(fs.readFileSync(path.join(CC_PLUGIN, "README.md"), "utf8"), /set up the [a-z-]+ plugin/);
});

// Claude Code asks before it loads a skill that has `allowed-tools`, so on a skill the model loads by
// itself the line costs every user a prompt, and a headless run can't load the skill at all.
test("no skill the model can load by itself carries allowed-tools", () => {
  const skills = path.join(CC_PLUGIN, "skills");
  const asks = fs.readdirSync(skills).filter((name) => {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(skills, name, "SKILL.md"), "utf8"))[1];
    return /^allowed-tools:/m.test(front) && !/^disable-model-invocation: true\r?$/m.test(front);
  });
  assert.deepEqual(asks, []);
  assert.doesNotMatch(memorySkill(CC_PLUGIN), /^allowed-tools:/m);
});

test("the built plugin's server/packs.mjs plans and applies the project block with its own skills", () => {
  const home = fs.mkdtempSync(path.join(TMP, "setup-home-"));
  const project = fs.realpathSync(fs.mkdtempSync(path.join(TMP, "setup-project-")));
  fs.mkdirSync(path.join(project, ".git"));
  const env = outsideRunnerEnv({ home });
  const packs = path.join(CC_PLUGIN, "server", "packs.mjs");
  const run = (...args) => spawnSync(process.execPath, [packs, ...args], { cwd: project, env, encoding: "utf8", windowsHide: true });
  const plan = run("project-setup");
  assert.equal(plan.status, 0, plan.stderr);
  assert.match(plan.stdout, /^lines: +search, correct, handoff, plan, catalog, catalog-own, verify, wrap-up, owner$/m);
  const apply = /^apply: +node "(.+)" (project-apply --expect [0-9a-f]{12})$/m.exec(plan.stdout);
  assert.ok(apply, plan.stdout);
  assert.equal(fs.realpathSync(apply[1]), fs.realpathSync(packs));
  const done = run(...apply[2].split(" "));
  assert.equal(done.status, 0, done.stderr);
  assert.match(fs.readFileSync(path.join(project, "CLAUDE.md"), "utf8"), /## Memory and checks/);
});
