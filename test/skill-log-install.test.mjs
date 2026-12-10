// packs-2 E1: how the skill log's hooks reach a host. The plugin's hooks.json (built by scripts/build-host-packages.mjs) carries a PreToolUse
// Skill entry, a PreToolUse Read entry behind Claude Code's `Read(**/SKILL.md)` filter and a UserPromptExpansion entry, all on the
// `skill.use` event; the shell-form marketplace (Claude Code before 2.1.314) gets none of them. The `skill.use` table's row is own-only and
// Claude-only, and the pack's registrations name what ships.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NAME, build } from "../scripts/build-host-packages.mjs";
import { STEP_TABLE, rowsFor, ownOnlySteps } from "../src/hooks/step-table.mjs";
import { steps, tools, sessionLines, typedHandlers } from "../src/packs/evolve/index.mjs";

function hooksOf(form) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "skill-log-install-")));
  try {
    build({ out: path.join(tmp, "out"), targets: ["claude-code"], hookForm: form });
    const file = path.join(tmp, "out", "claude-code", "plugins", NAME, "hooks", "hooks.json");
    return JSON.parse(fs.readFileSync(file, "utf8")).hooks;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

test("the plugin's hooks.json has the Skill, Read-with-filter and UserPromptExpansion entries, all on skill.use", () => {
  const h = hooksOf("exec");
  const pre = h.PreToolUse;
  const skill = pre.find((g) => g.matcher === "^Skill$");
  const read = pre.find((g) => g.matcher === "^Read$");
  assert.ok(skill && read);
  assert.deepEqual(skill.hooks[0].args.slice(1, 2), ["skill.use"]);
  assert.equal(read.hooks[0].if, "Read(**/SKILL.md)", "a read of any other file costs no process");
  assert.equal(skill.hooks[0].if, undefined);
  assert.deepEqual(h.UserPromptExpansion[0].hooks[0].args.slice(1, 2), ["skill.use"]);
  for (const g of [skill, read, h.UserPromptExpansion[0]]) {
    assert.equal(g.hooks[0].timeout, 5);
    assert.ok(g.hooks[0].args.includes("--plugin"), "the plugin's own entry");
  }
  // The edit-tools entry is where it was: a Skill call or a Read does not go through the guard.
  assert.match(pre[0].matcher, /Write\|Edit/);
});

test("the shell-form marketplace (Claude Code before 2.1.314) gets none of the skill entries", () => {
  const h = hooksOf("string");
  assert.equal(h.UserPromptExpansion, undefined);
  assert.equal(h.PreToolUse.length, 1);
  assert.doesNotMatch(JSON.stringify(h), /skill\.use/);
});

test("the table row: skill-log is own-only, Claude-only, and the observer never claims a prompt", () => {
  const rows = STEP_TABLE["skill.use"];
  assert.deepEqual(rows.map((r) => r.name), ["skill-log"]);
  assert.equal(rows[0].own, true);
  assert.deepEqual([...rows[0].hosts], ["claude"]);
  assert.ok(ownOnlySteps().includes("skill-log"));
  assert.equal(rowsFor("skill.use", { host: "codex", plugin: true }).length, 0, "no skill hook on Codex");
  assert.equal(rowsFor("skill.use", { host: "claude", plugin: true }).length, 1);
});

test("the pack registers its three steps, its tool and its notice, and nothing the lane does not own", () => {
  assert.deepEqual(steps, ["skill-log", "skill-log-prompt", "skill-index-refresh"]);
  assert.deepEqual(tools.map((t) => t.def.name), ["skills_insights"]);
  assert.deepEqual(sessionLines.map((l) => l.slot), ["notice"]);
  assert.deepEqual(typedHandlers, []);
});
