// API v2: dispatchHook (src/hooks/dispatch.mjs) is the body bin/hook.mjs wraps. For every
// event the dispatcher handles, the in-process answer is byte for byte the child's, on the
// same fixture HOME (rebuilt between the two runs so both start from the same state).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH, dispatchHook } from "../src/api/hooks.mjs";
import { writeGuards } from "../src/hooks/guards.mjs";
import { closeDb, db } from "../src/memory/episodic.mjs";

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-dispatch-")));
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const home = path.join(base, "home");
const root = path.join(home, ".agent-daemon");
const project = path.join(home, "work", "app");

const npmRule = { id: 7, kind: "command", decision: "ask", reason: "use pnpm, not npm", rule: { type: "command", program: "npm", subcommands: ["install", "i", "ci"], flags: null } };

async function fixture() {
  // The store this process opened on the last fixture goes with it.
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  writeGuards({ projects: { p1: { roots: [project], paused: false, rules: [npmRule] } } }, { root });
  // A store at the current schema, so neither run defers its capture to a detached upgrade
  // (a job that would race the next fixture).
  assert.ok(await db(), "the fixture store opens");
  closeDb();
}

const SCRUB = ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "CLAUDE_PROJECT_DIR", "AD_HOOK_HOST", "AD_HOOK_EVENT", "AD_HOOK_NO_MIGRATE", "AD_MEMORY_DB", "AD_HOME", "AD_TOOL_SHELL", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_CHILD_SESSION", "AD_WORKER"];
const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
for (const k of SCRUB) delete env[k];
// The in-process run sees the same environment and folder as the child.
for (const k of SCRUB) delete process.env[k];
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: root });

const s = (extra) => JSON.stringify({ session_id: "s1", cwd: project, ...extra });
const CASES = [
  ["session.start", s({ hook_event_name: "SessionStart", source: "startup" })],
  ["prompt.submit", s({ hook_event_name: "UserPromptSubmit", prompt: "always use pnpm, never npm, in this repo" })],
  ["tool.before", s({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "npm install left-pad" }, permission_mode: "default" })],
  ["tool.before", s({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, permission_mode: "default" })],
  ["tool.after", s({ hook_event_name: "PostToolUse", tool_name: "CronCreate", tool_input: { prompt: "check the build" } })],
  ["stop", s({ hook_event_name: "Stop" })],
  ["session.end", s({ hook_event_name: "SessionEnd" })],
  ["subagent.stop", s({ hook_event_name: "SubagentStop", last_assistant_message: "done" })],
  ["no.such.event", s({})],
  ["prompt.submit", "{ not json"],
  ["tool.before", "{ not json"],
  ["stop", ""],
];

for (const host of [null, "codex"]) {
  for (const [event, raw] of CASES) {
    test(`dispatchHook = bin/hook.mjs: ${event}${host ? ` --host ${host}` : ""} ${raw.slice(0, 40)}`, { timeout: 60_000 }, async () => {
      await fixture();
      const args = [HOOK_PATH, event, ...(host ? ["--host", host] : [])];
      const child = spawnSync(process.execPath, args, { input: raw, env, cwd: project, encoding: "utf8", timeout: 50_000 });
      assert.equal(child.status, 0, child.stderr);
      await fixture();
      const cwd = process.cwd();
      process.chdir(project);
      let r;
      try {
        r = await dispatchHook(event, raw, { host });
      } finally {
        process.chdir(cwd);
      }
      assert.equal(r.code, 0);
      assert.equal(r.text, child.stdout);
      assert.deepEqual(r.output, child.stdout ? JSON.parse(child.stdout) : {});
      for (const k of ["AD_HOOK_HOST", "AD_HOOK_EVENT", "AD_HOOK_NO_MIGRATE"]) assert.equal(process.env[k], undefined, `${k} put back`);
    });
  }
}

test("dispatchHook takes a payload object and writes to a given stdout", async () => {
  await fixture();
  let written = "";
  const r = await dispatchHook("tool.before", { session_id: "s1", cwd: project, tool_name: "Bash", tool_input: { command: "npm install x" }, permission_mode: "default" }, { stdout: { write: (t) => (written += t) } });
  assert.equal(written, r.text);
  assert.match(r.text, /pnpm/);
});

test("a payload that is no object (null, a number, a list) is an empty one: the hook answers and exits 0", async () => {
  await fixture();
  for (const event of ["prompt.submit", "session.start", "tool.before", "stop"]) for (const raw of ["null", "7", "[]", ""]) {
    const r = spawnSync(process.execPath, [HOOK_PATH, event], { input: raw, env, cwd: project, encoding: "utf8" });
    assert.equal(r.status, 0, `${event} ${raw}: ${r.stderr}`);
    assert.doesNotThrow(() => JSON.parse(r.stdout || "{}"), `${event} ${raw}`);
  }
});
