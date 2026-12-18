// PL2: the Codex install ships no plan-review skill and no reviewer agents (Codex has no subagents to run them); Claude Code's plugin has both.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packSkills, packSkillsFor } from "../src/packs/skills.mjs";
import { planCodexSkills } from "../src/memory-install/codex-skills.mjs";
import { writeAgents, writePackSkills } from "../scripts/build-host-packages.mjs";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-codex-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test("plan-review is Claude-only in the registry", () => {
  assert.deepEqual(packSkills().find((s) => s.name === "plan-review").hosts, ["claude"]);
  assert.ok(packSkillsFor("claude").some((s) => s.name === "plan-review"));
  assert.ok(!packSkillsFor("codex").some((s) => s.name === "plan-review"));
  assert.ok(packSkillsFor("codex").some((s) => s.name === "plan-change"));
});

test("Codex setup plans no plan-review and writes no agent file", () => {
  const ctx = { root: path.join(TMP, "ad"), home: path.join(TMP, "home"), env: { CODEX_HOME: path.join(TMP, "home", ".codex") }, packageRoot: REPO, version: "1.2.3", command: (v) => `ad memory ${v}`, platform: "linux" };
  const plan = planCodexSkills(ctx);
  const names = plan.map((p) => p.name);
  assert.ok(names.includes("plan-change"));
  assert.ok(!names.includes("plan-review"));
  for (const p of plan) for (const f of p.files ?? []) assert.doesNotMatch(f.path, /^agents\/.*\.md$/, `${p.name}: ${f.path}`);
  assert.ok(!plan.some((p) => /plan-reviewer/.test(JSON.stringify(p.files ?? []))));
});

test("Claude Code's plugin gets plan-review and both reviewer agents", () => {
  const dir = path.join(TMP, "plugin");
  const skills = writePackSkills(dir);
  const agents = writeAgents(dir);
  assert.ok(skills.includes("skills/plan-review/SKILL.md"));
  assert.ok(agents.includes("agents/plan-reviewer-tech.md"));
  assert.ok(agents.includes("agents/plan-reviewer-product.md"));
});
