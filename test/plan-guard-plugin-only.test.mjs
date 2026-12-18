// PL3: the plan guard is a tool.before row for both entries (the plugin's own PreToolUse entry and ad's), so a plugin-only install gets it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rowsFor, STEP_TABLE } from "../src/hooks/step-table.mjs";

test("plan-guard runs on the plugin entry and on ad's, on both hosts, after the guard; it is not own-only", () => {
  const row = STEP_TABLE["tool.before"].find((r) => r.id === "plan.plan-guard");
  assert.ok(row);
  assert.equal(row.own, false);
  assert.equal(row.plugin, null);
  assert.equal(row.hosts, null);
  for (const host of ["claude", "codex"]) for (const plugin of [true, false]) {
    const ids = rowsFor("tool.before", { host, plugin, tool: "Write" }).map((r) => r.id);
    assert.ok(ids.includes("plan.plan-guard"), `${host} plugin=${plugin}`);
    if (ids.includes("core.verify-guard")) assert.ok(ids.indexOf("plan.plan-guard") > ids.indexOf("core.verify-guard"));
  }
});

test("plan-stop is a Stop row after verify-stop, with 800 ms of the shared deadline, before the handoff draft", () => {
  const ids = STEP_TABLE.stop.map((r) => r.id);
  assert.ok(ids.indexOf("plan.plan-stop") > ids.indexOf("core.verify-stop"));
  assert.ok(ids.indexOf("plan.plan-stop") < ids.indexOf("handoff.handoff-draft"));
  const row = STEP_TABLE.stop.find((r) => r.id === "plan.plan-stop");
  assert.equal(row.minLeftMs, 800);
  assert.equal(row.after, false);
});
