// planClaudeHooks keeps ad's own entries (only ad's steps) as they are: ad's Bash guard,
// MCP audit, skill use, session-end digest and older `ad hook …` entries are never removed
// by this package's install; memory entries are still replaced by its routes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOK_PATH, planClaudeHooks } from "../src/hooks/routes.mjs";

const AD = "/opt/ad/runtime/bin/hook.mjs";
const exec = (event, extra = {}) => ({ type: "command", command: "node", args: [AD, event], timeout: 5, ...extra });

test("ad's own entries survive the plan; memory entries are replaced", () => {
  const hooks = {
    PreToolUse: [
      { matcher: "Bash", hooks: [exec("bash.guard")] },
      { matcher: "mcp__.*", hooks: [exec("mcp.audit")] },
      { matcher: "Skill", hooks: [exec("skill.use")] },
      { matcher: "Bash", hooks: [{ type: "command", command: "ad hook bash-pre" }] },
    ],
    UserPromptExpansion: [{ hooks: [exec("skill.use")] }],
    SessionEnd: [{ hooks: [exec("session.end")] }],
    SessionStart: [{ hooks: [exec("session.start")] }],
  };
  const plan = planClaudeHooks(hooks, { steps: ["session-start"], hookPath: HOOK_PATH });
  const flat = JSON.stringify(plan.hooks);
  for (const ev of ["bash.guard", "mcp.audit", "skill.use", "session.end"]) assert.ok(flat.includes(`"${ev}"`), `${ev} kept`);
  assert.ok(flat.includes("ad hook bash-pre"), "older ad hook entry kept");
  assert.equal(plan.hooks.UserPromptExpansion.length, 1);
  assert.equal(plan.hooks.SessionEnd.length, 1);
  // ad's session.start (a memory step) is replaced by this package's route.
  const starts = plan.hooks.SessionStart.flatMap((g) => g.hooks);
  assert.equal(starts.length, 1);
  assert.deepEqual(starts[0].args, [HOOK_PATH, "session.start"]);
  assert.ok(!plan.removed.some((o) => ["bash.guard", "mcp.audit", "skill.use", "session.end"].includes(o.info.event)), "removed lists no ad entry");
  // Planning again changes nothing.
  assert.equal(planClaudeHooks(plan.hooks, { steps: ["session-start"], hookPath: HOOK_PATH }).changed, false);
});

test("--ad-only marks ad's own dispatcher entry: classified as ad's, never removed or rewritten", async () => {
  const { classifyHandler } = await import("../src/hooks/routes.mjs");
  assert.equal(classifyHandler(exec("session.start", { args: [AD, "session.start", "--ad-only"] })).adOnly, true);
  assert.equal(classifyHandler({ type: "command", command: `node "${AD}" prompt.submit --ad-only` }).adOnly, true);
  assert.equal(classifyHandler(exec("session.start")).adOnly, undefined);
  const mine = { type: "command", command: "node", args: [AD, "session.start", "--ad-only"], timeout: 7 };
  const before = { type: "command", command: "node", args: [AD, "tool.before", "--ad-only"], timeout: 9 };
  const hooks = { SessionStart: [{ hooks: [mine] }], PreToolUse: [{ hooks: [before] }] };
  const plan = planClaudeHooks(hooks, { steps: ["session-start"], hookPath: HOOK_PATH });
  const starts = plan.hooks.SessionStart.flatMap((g) => g.hooks);
  assert.ok(starts.some((h) => JSON.stringify(h) === JSON.stringify(mine)), "ad's --ad-only entry kept as it is");
  assert.ok(plan.hooks.PreToolUse.flatMap((g) => g.hooks).some((h) => JSON.stringify(h) === JSON.stringify(before)));
  assert.ok(!plan.removed.some((o) => o.handler === mine || o.handler === before), "removed lists no --ad-only entry");
  assert.equal(planClaudeHooks(plan.hooks, { steps: ["session-start"], hookPath: HOOK_PATH }).changed, false);
});
