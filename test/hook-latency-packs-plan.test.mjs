// PL3: the plan guard stays cheap on the tool.before path (no git; p50 within the doubled latency limit of an in-process row), and a non-write
// call costs next to nothing.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import { planGuard } from "../src/packs/plan/gate.mjs";

const F = gateFixture("plan-latency-");
after(F.cleanup);
const p50 = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test("p50 of a write under 40 ms in process; a read call under 5 ms", async () => {
  const c = F.fresh();
  // no pre-warm: the first write pays the gate's import, and stays well inside the limit
  const t0 = performance.now();
  await planGuard(c.write("src/cold.mjs"));
  const cold = performance.now() - t0;
  console.log(`plan-guard cold write ${cold.toFixed(2)} ms`);
  assert.ok(cold < 250, `cold write ${cold}`);
  const writes = [];
  for (let i = 0; i < 30; i++) {
    const x = c.write(`src/f${i}.mjs`);
    const t = performance.now();
    await planGuard(x);
    writes.push(performance.now() - t);
  }
  const reads = [];
  for (let i = 0; i < 30; i++) {
    const x = c.write("src/a.mjs");
    x.call.input.tool_name = "Read";
    const t = performance.now();
    await planGuard(x);
    reads.push(performance.now() - t);
  }
  console.log(`plan-guard p50: write ${p50(writes).toFixed(2)} ms, read ${p50(reads).toFixed(2)} ms`);
  assert.ok(p50(writes) < 40, `write p50 ${p50(writes)}`);
  assert.ok(p50(reads) < 5, `read p50 ${p50(reads)}`);
});

test("a Read or a Grep never reaches the gate: the row's matcher leaves it out", async () => {
  const { rowsFor } = await import("../src/hooks/step-table.mjs");
  for (const tool of ["Read", "Grep", "Glob", "WebFetch"]) for (const plugin of [true, false]) assert.ok(!rowsFor("tool.before", { host: "claude", plugin, tool }).some((r) => r.name === "plan-guard"), tool);
  for (const tool of ["Write", "Edit", "Bash", "apply_patch"]) assert.ok(rowsFor("tool.before", { host: "claude", plugin: true, tool }).some((r) => r.name === "plan-guard"), tool);
});
