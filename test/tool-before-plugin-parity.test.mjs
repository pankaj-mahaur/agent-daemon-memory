// tool.before's two entries, ad's own and the plugin's, for the same call (packs-2 P0.1b): nothing asks in any mode, read-only
// included; the delete block denies on both with the same words; and with ad's own entry present the plugin's copy stands down.
// Rows' bodies run through the real dispatcher (testkit/dispatch-golden.mjs).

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

const WRITES = [
  ["Write", (h) => tb(h, "Write", { file_path: `${project(h)}/a.txt`, content: "x" })],
  ["Edit", (h) => tb(h, "Edit", { file_path: `${project(h)}/a.txt`, old_string: "a", new_string: "b" })],
  ["Bash rm", (h) => tb(h, "Bash", { command: "rm -f old.txt" })],
  ["Bash git commit", (h) => tb(h, "Bash", { command: "git commit -m x" })],
];
const DELETES = [
  ["rm memory folder", (h) => tb(h, "Bash", { command: `rm -rf "${h}/.agent-daemon"` })],
  ["rm host folder", (h) => tb(h, "Bash", { command: "cd ~ && rm -rf .claude" })],
  ["empty settings", (h) => tb(h, "Write", { file_path: `${h}/.claude/settings.json`, content: "" })],
];

const run = (state, name, payload, pre) => runCase(root, { name, event: "tool.before", pre, payload }, state, { raw: true });
const out = (stdout) => JSON.parse(stdout || "{}");

test("tool-before-plugin-parity: setup", async () => {
  await buildTemplate(root);
});

for (const m of [null, "read-only", "part-by-part", "nonstop", "off", "plan-only", "guided", "step-through"]) {
  test(`tool-before-plugin-parity: mode ${m ?? "not set"}: no write asks or stops, on either entry`, async () => {
    for (const [name, payload] of WRITES) for (const state of [PLUGIN_ONLY, AD_ENTRY]) {
      const r = await run(state, name, payload, m ? mode(m) : undefined);
      assert.equal(out(r.stdout).hookSpecificOutput?.permissionDecision, undefined, `${name}: ${r.stdout}`);
    }
  });
}

test("tool-before-plugin-parity: the delete block denies on both entries with the same words, read-only or not", async () => {
  for (const [name, payload] of DELETES) {
    const mine = await run(PLUGIN_ONLY, name, payload);
    const d = out(mine.stdout).hookSpecificOutput;
    assert.equal(d?.permissionDecision, "deny", name);
    assert.match(d.permissionDecisionReason, /carry on with the rest of the work/);
    assert.doesNotMatch(d.permissionDecisionReason, /[Aa]sk|[Tt]ell the user|protect off/);
    assert.equal(mine.stdout, (await run(AD_ENTRY, name, payload)).stdout, name);
    assert.equal(mine.stdout, (await run(PLUGIN_ONLY, name, payload, mode("read-only"))).stdout, name);
  }
});

for (const ad of ["own", "foreign"]) {
  test(`tool-before-plugin-parity: with ad's entry present (${ad}), the plugin's copy stands down`, async () => {
    const [name, payload] = DELETES[0];
    assert.equal((await run({ ...WITH_AD, ad }, name, payload)).stdout, "{}");
    assert.equal(out((await run({ ...AD_ENTRY, ad }, name, payload)).stdout).hookSpecificOutput?.permissionDecision, "deny");
  });
}

test("tool-before-plugin-parity: an older ad with no tool.before entry (legacy): the plugin's copy decides", async () => {
  assert.equal(out((await run({ ...WITH_AD, ad: "legacy" }, ...DELETES[0])).stdout).hookSpecificOutput?.permissionDecision, "deny");
});

test("tool-before-plugin-parity: a row that throws on the plugin's entry is logged under its own name, and a deny before it stays", async () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.name === "verify-guard");
  const saved = row.run;
  row.run = async () => { throw new Error("guard broke"); };
  try {
    const r = await run(PLUGIN_ONLY, "w", WRITES[0][1]);
    assert.equal(r.stdout, "{}");
    const log = Object.entries(r.files).filter(([k]) => k.endsWith("hook.log")).map(([, v]) => v).join("\n");
    assert.match(log, /verify guard failed \(the call ran unchecked\): guard broke/);
    assert.equal(out((await run(PLUGIN_ONLY, "d", DELETES[0][1])).stdout).hookSpecificOutput?.permissionDecision, "deny");
  } finally {
    row.run = saved;
  }
});
