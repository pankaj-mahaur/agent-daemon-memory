// H2: the typed `handoff` command's skill: typed only on both hosts, one more typed command (at most 15 in all), the Claude skill may run only the
// packs handoff verbs and the propose tool, and the body names the four forms and says the notes are saved at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMANDS, renderCommandSkill } from "../src/memory-install/command-skills.mjs";
import { PRODUCT } from "../src/product.mjs";

test("handoff is one of the typed commands, and there are at most 15", () => {
  assert.ok(COMMANDS.includes("handoff"));
  assert.ok(COMMANDS.length <= 15, `${COMMANDS.length} typed commands`);
});

test("the Claude Code skill: typed only, the packs handoff verbs and the propose tool, nothing else allowed", () => {
  const [skill] = renderCommandSkill("claude-code", "handoff", { version: "9.9.9" });
  const front = /^---\n([\s\S]*?)\n---/.exec(skill.text)[1];
  assert.match(front, /^name: handoff$/m);
  assert.match(front, /^disable-model-invocation: true$/m);
  assert.match(front, /^allowed-tools: Bash\(.*server\/packs\.mjs" handoff save:\*\), Bash\(.* handoff pin:\*\), Bash\(.* handoff unpin:\*\), .*handoff_propose/m);
  // rm deletes records (reviewed and pinned ones too) and config changes switches: neither is pre-approved, and the verb is never a bare wildcard
  assert.equal(/handoff rm|handoff config|handoff:\*/.test(front), false);
  assert.equal(/handoff_get/.test(front), false);
  for (const form of ["save", "propose", "pin", "unpin"]) assert.match(skill.text, new RegExp(form));
  assert.match(skill.text, /saved at once for the next session, marked as written by the agent and not reviewed/);
});

test("the Codex skill: $<package>-handoff, typed only (no implicit invocation)", () => {
  const files = renderCommandSkill("codex", "handoff", { version: "9.9.9", launcher: "/x/launch.mjs" });
  assert.match(files[0].text, new RegExp(`^name: ${PRODUCT.package}-handoff$`, "m"));
  assert.match(files[0].text, /packs handoff/);
  assert.match(files[1].text, /allow_implicit_invocation: false/);
});
