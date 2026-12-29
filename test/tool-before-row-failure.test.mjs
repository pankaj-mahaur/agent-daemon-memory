// packs-2 P0.1a: a tool.before row that throws is logged and ends the chain, but a decision an earlier row made is never lost, in
// either entry. (The old dispatcher's catch printed {} and dropped it.) The rows' bodies are stand-ins here.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STEP_TABLE } from "../src/hooks/step-table.mjs";
import { buildTemplate, newRoot, runCase } from "../testkit/dispatch-golden.mjs";

const root = newRoot();
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const CASE = { name: "x", event: "tool.before", payload: (h) => ({ session_id: "s", cwd: `${h}/work/app`, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, permission_mode: "default" }) };
const DENY = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "earlier row" } };

async function withRows(first, second, state) {
  const [a, b] = ["rules-check", "verify-guard"].map((n) => STEP_TABLE["tool.before"].find((r) => r.name === n));
  const saved = [a.run, b.run];
  a.run = first;
  b.run = second;
  try {
    await buildTemplate(root);
    return await runCase(root, CASE, { ad: "none", launched: false, host: "claude", ...state }, { raw: true });
  } finally {
    [a.run, b.run] = saved;
  }
}
const log = (r) => Object.entries(r.files).filter(([k]) => k.endsWith("hook.log")).map(([, v]) => v).join("\n");

for (const plugin of [false, true]) {
  test(`tool-before-row-failure (plugin=${plugin}): a deny from an earlier row survives a later row's failure, and the failure is logged`, async () => {
    const r = await withRows(async (ctx) => { ctx.call.out = DENY; }, async () => { throw new Error("guard broke"); }, { plugin });
    assert.deepEqual(JSON.parse(r.stdout), DENY);
    assert.match(log(r), plugin ? /verify guard failed \(the call ran unchecked\): guard broke/ : /tool\.before failed \(it ran unchecked\): guard broke/);
  });
  test(`tool-before-row-failure (plugin=${plugin}): with nothing decided, a failing row answers {} and the later rows do not run`, async () => {
    let later = false;
    const r = await withRows(async () => { throw new Error("first broke"); }, async () => { later = true; }, { plugin });
    assert.equal(r.stdout, "{}");
    assert.equal(later, false);
    assert.match(log(r), /first broke/);
  });
}
