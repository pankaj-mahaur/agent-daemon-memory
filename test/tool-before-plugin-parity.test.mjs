// packs-2 P0.1b: the work mode's read-only ask runs on the plugin's own PreToolUse entry, so a plugin-only install asks before a write,
// with the words and the write test ad's entry has. With ad's own rules-check entry present the plugin's copy stands down (nothing
// asks twice); modes other than read-only change nothing. Rows' bodies run through the real dispatcher (testkit/dispatch-golden.mjs).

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
  ["Write", (h) => tb(h, "Write", { file_path: `${project(h)}/a.txt`, content: "x" }), "a file edit"],
  ["Edit", (h) => tb(h, "Edit", { file_path: `${project(h)}/a.txt`, old_string: "a", new_string: "b" }), "a file edit"],
  ["MultiEdit", (h) => tb(h, "MultiEdit", { file_path: `${project(h)}/a.txt`, edits: [] }), "a file edit"],
  ["Bash redirect", (h) => tb(h, "Bash", { command: "echo hi > notes.txt" }), "a file change"],
  ["Bash rm", (h) => tb(h, "Bash", { command: "rm -f old.txt" }), "a file change"],
  ["Bash git commit", (h) => tb(h, "Bash", { command: "git commit -m x" }), "a git write"],
];
const READS = [
  ["Bash ls", (h) => tb(h, "Bash", { command: "ls -la" })],
  ["Bash git status", (h) => tb(h, "Bash", { command: "git status --short" })],
];

const run = (state, name, payload, pre) => runCase(root, { name, event: "tool.before", pre, payload }, state, { raw: true });
const reason = (what) => `Work mode read-only is on for this session: this is ${what}. Allow it only if the user wants it; /agent-daemon-memory:mode off ends read-only.`;
const asked = (stdout) => JSON.parse(stdout).hookSpecificOutput;

test("tool-before-plugin-parity: setup", async () => {
  await buildTemplate(root);
});

for (const [name, payload, what] of WRITES) {
  test(`tool-before-plugin-parity: a plugin-only install in read-only mode asks before ${name}, with ad's words`, async () => {
    const mine = await run(PLUGIN_ONLY, name, payload, mode("read-only"));
    assert.deepEqual(asked(mine.stdout), { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason(what) });
    // The same bytes ad's own entry prints for the same call.
    const ads = await run(AD_ENTRY, name, payload, mode("read-only"));
    assert.equal(mine.stdout, ads.stdout);
  });
}

for (const [name, payload] of READS) {
  test(`tool-before-plugin-parity: ${name} is not a write, so read-only does not ask on a plugin-only install`, async () => {
    assert.equal((await run(PLUGIN_ONLY, name, payload, mode("read-only"))).stdout, "{}");
  });
}

for (const ad of ["own", "foreign", "legacy"]) {
  test(`tool-before-plugin-parity: with ad's entry present (${ad}), the plugin's copy stands down and ad's entry asks once`, async () => {
    const w = WRITES[0];
    const plugin = await run({ ...WITH_AD, ad }, w[0], w[1], mode("read-only"));
    assert.equal(plugin.stdout, "{}", "the plugin's entry leaves the ask to ad's");
    const entry = await run({ ...AD_ENTRY, ad }, w[0], w[1], mode("read-only"));
    assert.equal(asked(entry.stdout).permissionDecision, "ask");
  });
}

test("tool-before-plugin-parity: a row that throws on the plugin's entry is logged under its own name", async () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.name === "work-mode-ask");
  const saved = row.run;
  row.run = async () => { throw new Error("ask broke"); };
  try {
    const r = await run(PLUGIN_ONLY, "w", WRITES[0][1], mode("read-only"));
    assert.equal(r.stdout, "{}");
    const log = Object.entries(r.files).filter(([k]) => k.endsWith("hook.log")).map(([, v]) => v).join("\n");
    assert.match(log, /work mode ask failed \(the call ran unasked\): ask broke/);
  } finally {
    row.run = saved;
  }
});

test("tool-before-plugin-parity: the plugin's copy never runs on ad's entry", async () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.name === "work-mode-ask");
  const saved = row.run;
  let ran = 0;
  row.run = async () => { ran += 1; };
  try {
    await run(AD_ENTRY, "w", WRITES[0][1], mode("read-only"));
    assert.equal(ran, 0);
    await run(PLUGIN_ONLY, "w", WRITES[0][1], mode("read-only"));
    assert.equal(ran, 1);
  } finally {
    row.run = saved;
  }
});

for (const m of ["part-by-part", "guided", "nonstop", "off"]) {
  test(`tool-before-plugin-parity: mode ${m} leaves a write as it was (no ask from this row)`, async () => {
    const mine = await run(PLUGIN_ONLY, "w", WRITES[0][1], mode(m));
    assert.equal(mine.stdout, "{}");
  });
}

// PL3: plan-only's ask comes from the plan gate's row (plan-guard), not the read-only row: once per session, for product code with no approved plan.
test("tool-before-plugin-parity: mode plan-only: the plan gate asks for the first product-code write (once per session: test/plan-stop-plan-only)", async () => {
  const first = JSON.parse((await run(PLUGIN_ONLY, "w", WRITES[0][1], mode("plan-only"))).stdout);
  assert.equal(first.hookSpecificOutput?.permissionDecision, "ask");
  assert.match(first.hookSpecificOutput.permissionDecisionReason, /^plan-only: /);
});

test("tool-before-plugin-parity: no mode set, a write is not asked", async () => {
  assert.equal((await run(PLUGIN_ONLY, "w", WRITES[0][1])).stdout, "{}");
});

test("tool-before-plugin-parity: self-protection decides first, and a read-only ask never relaxes it", async () => {
  const protectedWrite = (h) => tb(h, "Bash", { command: `rm -rf ${h}/.agent-daemon` });
  const mine = await run(PLUGIN_ONLY, "sp", protectedWrite, mode("read-only"));
  const none = await run(PLUGIN_ONLY, "sp", protectedWrite);
  assert.equal(mine.stdout, none.stdout, "the same decision with or without read-only");
});

test("tool-before-plugin-parity: a stub step runs on both entries, behind the ask: a decision made before it stays (the plan-guard seam)", async () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.name === "verify-guard");
  const saved = row.run;
  const seen = [];
  row.run = async (ctx) => {
    seen.push(ctx.plugin ? "plugin" : "ad");
    ctx.call.out ??= { systemMessage: "stub decided" };
  };
  try {
    const clear = await run(PLUGIN_ONLY, "w", WRITES[0][1]);
    assert.equal(JSON.parse(clear.stdout).systemMessage, "stub decided");
    const decided = await run(PLUGIN_ONLY, "w", WRITES[0][1], mode("read-only"));
    assert.equal(asked(decided.stdout).permissionDecision, "ask", "read-only asked first; the stub did not replace it");
    await run(AD_ENTRY, "w", WRITES[0][1]);
    assert.deepEqual(seen, ["plugin", "plugin", "ad"]);
  } finally {
    row.run = saved;
  }
});
