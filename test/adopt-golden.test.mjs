// packs-2 P0.1a: planAdopt (memory-install/adopt.mjs) and planClaudeHooks (hooks/routes.mjs) over fixture settings files give
// the same result as before the dispatcher went step-driven. Both read ROUTES / AD_STEPS and adEventOf. test/golden/adopt.json.

import { test } from "node:test";
import { planAdopt } from "../src/memory-install/adopt.mjs";
import { planClaudeHooks, routesFor } from "../src/hooks/routes.mjs";
import { assertGolden } from "../testkit/golden.mjs";

// One line per fixture: a failing diff names the fixture, and the file stays small.
const lines = (o) => `${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join("\n")}`;

const LAUNCHER = "/opt/mem/memory/launch/run.mjs";
const AD_HOOK = "/opt/ad/runtime/bin/hook.mjs";
const cmd = (command, extra = {}) => ({ type: "command", command, timeout: 10, ...extra });
const group = (command, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [cmd(command)] });
const disp = (event, extra = []) => ({ type: "command", command: "node", args: [AD_HOOK, event, ...extra], timeout: 10 });

const FIXTURES = {
  "ad's older entries, every form": {
    UserPromptSubmit: [group("ad hook user-prompt-extract"), group("ad hook capability-route-advice"), group("ad query-retrieve")],
    SessionStart: [group("ad session-start")],
    PreToolUse: [group("ad hook bash-pre", "Bash"), group("ad hook mcp-pre", "mcp__.*"), group("ad hook skill-use", "Skill")],
    UserPromptExpansion: [group("ad hook skill-use")],
    PostToolUse: [group("ad hook bash-post", "Bash"), group("ad hook edit-post", "Edit|Write|MultiEdit")],
    SessionEnd: [group("ad digest"), group("ad hook session-end-digest")],
  },
  "ad's dispatcher entries": {
    UserPromptSubmit: [{ hooks: [disp("prompt.submit")] }],
    SessionStart: [{ hooks: [disp("session.start")] }],
    PreToolUse: [{ matcher: "Bash|Write|Edit", hooks: [disp("tool.before")] }, { matcher: "Bash", hooks: [disp("bash.guard")] }, { matcher: "mcp__.*", hooks: [disp("mcp.audit")] }, { matcher: "Skill", hooks: [disp("skill.use")] }],
    PostToolUse: [{ hooks: [disp("tool.after")] }],
    Stop: [{ hooks: [disp("stop")] }],
    SessionEnd: [{ hooks: [disp("session.end")] }, { hooks: [disp("session.mark")] }],
    PreCompact: [{ hooks: [disp("pre.compact")] }],
    SubagentStop: [{ hooks: [disp("subagent.stop")] }],
  },
  "the user's own hooks beside ad's, and an entry with an if": {
    PreToolUse: [{ matcher: "Bash", hooks: [cmd("my-linter --check"), cmd("ad hook bash-pre", { if: "Bash(git *)" })] }],
    SessionStart: [{ matcher: "startup", hooks: [cmd("ad session-start"), cmd("echo hi")] }],
    Notification: [{ hooks: [cmd("notify-send done")] }],
  },
  "launcher entries already there": {
    UserPromptSubmit: [{ hooks: [{ type: "command", command: "node", args: [LAUNCHER, "hook", "prompt.submit", "--host", "claude-code"], timeout: 10 }, cmd("ad hook user-prompt-extract")] }],
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "node", args: [LAUNCHER, "hook", "tool.before", "--host", "claude-code"], timeout: 5, onFailure: "continue" }] }],
  },
  "nothing of ad's": { PreToolUse: [group("my-linter", "Bash")] },
  empty: {},
};

test("adopt-golden: planAdopt over fixture settings files is unchanged", () => {
  const out = {};
  for (const [name, hooks] of Object.entries(FIXTURES)) {
    for (const host of ["claude-code", "codex"]) {
      for (const adHook of [null, AD_HOOK]) {
        out[`${name} | ${host} | adHook=${adHook ? "given" : "found"}`] = planAdopt(structuredClone(hooks), { host, launcher: LAUNCHER, adHook, node: "node", platform: "linux" });
      }
    }
  }
  assertGolden("adopt.json", lines(out));
});

test("adopt-golden: planClaudeHooks and routesFor over the same fixtures are unchanged", () => {
  const out = {};
  const stepSets = { none: [], memory: ["user-prompt-extract", "query-retrieve", "session-start"], wrapup: ["wrapup-stop", "wrapup-mark", "wrapup-snapshot"], all: ["user-prompt-extract", "query-retrieve", "session-start", "wrapup-stop", "wrapup-mark", "wrapup-snapshot", "scheduled-hashes", "subagent-hashes", "verify-recorder", "flows-profile-check"] };
  for (const [name, hooks] of Object.entries(FIXTURES)) {
    for (const [sn, steps] of Object.entries(stepSets)) {
      for (const form of ["exec", "string"]) out[`${name} | ${sn} | ${form}`] = planClaudeHooks(structuredClone(hooks), { steps, hookPath: "/opt/mem/bin/hook.mjs", form, oldPluginTags: form === "string", exists: () => true });
    }
  }
  for (const [sn, steps] of Object.entries(stepSets)) for (const host of ["claude", "codex"]) out[`routesFor | ${sn} | ${host}`] = routesFor(steps, host);
  assertGolden("adopt-routes.json", lines(out));
});
