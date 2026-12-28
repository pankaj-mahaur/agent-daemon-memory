// The work modes on the tool.before entries (packs-2 P0.1b): a mode is guidance, so no mode makes a tool call ask or be denied, on the plugin's
// own PreToolUse entry or on ad's, and none changes what self-protection decides. Rows' bodies run through the real dispatcher
// (testkit/dispatch-golden.mjs).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STEP_TABLE } from "../src/hooks/step-table.mjs";
import { buildTemplate, newRoot, runCase } from "../testkit/dispatch-golden.mjs";

const root = newRoot();
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const SID = "s-golden-1";
const project = (h) => `${h}/work/app`;
const tb = (h, tool, input) => ({ session_id: SID, cwd: project(h), hook_event_name: "PreToolUse", tool_name: tool, tool_input: input, permission_mode: "default" });
const up = (h, prompt) => ({ session_id: SID, cwd: project(h), hook_event_name: "UserPromptSubmit", prompt });
const mode = (name) => [["prompt.submit", (h) => up(h, `/agent-daemon-memory:mode ${name}`)]];

const PLUGIN_ONLY = { plugin: true, ad: "none", launched: false, host: "claude" };
const WITH_AD = { plugin: true, ad: "own", launched: false, host: "claude" };
const AD_ENTRY = { plugin: false, ad: "own", launched: false, host: "claude" };

const CALLS = [
  ["Write", (h) => tb(h, "Write", { file_path: `${project(h)}/a.txt`, content: "x" })],
  ["Edit", (h) => tb(h, "Edit", { file_path: `${project(h)}/a.txt`, old_string: "a", new_string: "b" })],
  ["Bash redirect", (h) => tb(h, "Bash", { command: "echo hi > notes.txt" })],
  ["Bash git commit", (h) => tb(h, "Bash", { command: "git commit -m x" })],
];

const run = (state, name, payload, pre) => runCase(root, { name, event: "tool.before", pre, payload }, state, { raw: true });

test("tool-before-plugin-parity: setup", async () => {
  await buildTemplate(root);
});

// (plan-only, guided and step-through are modes of older versions: typing one sets nothing)
for (const m of ["read-only", "part-by-part", "nonstop", "off", "plan-only", "guided", "step-through"]) {
  test(`tool-before-plugin-parity: mode ${m} leaves every call as it is, on both entries`, async () => {
    for (const state of [PLUGIN_ONLY, WITH_AD, AD_ENTRY]) {
      for (const [name, payload] of CALLS) assert.equal((await run(state, name, payload, mode(m))).stdout, (await run(state, name, payload)).stdout, name);
    }
    assert.equal((await run(PLUGIN_ONLY, "w", CALLS[0][1], mode(m))).stdout, "{}");
  });
}

test("tool-before-plugin-parity: self-protection decides the same with or without read-only", async () => {
  const protectedWrite = (h) => tb(h, "Bash", { command: `rm -rf ${h}/.agent-daemon` });
  assert.equal((await run(PLUGIN_ONLY, "sp", protectedWrite, mode("read-only"))).stdout, (await run(PLUGIN_ONLY, "sp", protectedWrite)).stdout);
});

test("tool-before-plugin-parity: a stub step runs on both entries", async () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.name === "verify-guard");
  const saved = row.run;
  const seen = [];
  row.run = async (ctx) => {
    seen.push(ctx.plugin ? "plugin" : "ad");
    ctx.call.out ??= { systemMessage: "stub decided" };
  };
  try {
    const clear = await run(PLUGIN_ONLY, "w", CALLS[0][1]);
    assert.equal(JSON.parse(clear.stdout).systemMessage, "stub decided");
    await run(AD_ENTRY, "w", CALLS[0][1]);
    assert.deepEqual(seen, ["plugin", "ad"]);
  } finally {
    row.run = saved;
  }
});
