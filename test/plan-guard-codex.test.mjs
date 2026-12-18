// PL3: Codex's tool.before: an apply_patch write counts, the nudge is a user-only line, and plan-only's ask (Codex can't ask) is a nudge, never a deny.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-guard-codex-");
after(F.cleanup);
const patch = (files) => `*** Begin Patch\n${files.map((f) => `*** Add File: ${f}\n+x\n`).join("")}*** End Patch\n`;
const call = (c, files) => {
  const x = c.write("x", { host: "codex" });
  x.call.input = { ...x.call.input, tool_name: "apply_patch", tool_input: { input: patch(files) }, turn_id: "t1" };
  return x;
};

test("a 6-file patch nudges once with the Codex typed form", async () => {
  const c = F.fresh();
  const x = call(c, [1, 2, 3, 4, 5, 6].map((i) => `src/f${i}.mjs`));
  await G.planGuard(x);
  assert.match(x.call.out.systemMessage, /6 files so far; .*\$agent-daemon-memory-plan/);
});

test("plan-only on Codex: the first write is a nudge line, never a deny", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  const x = call(c, ["src/a.mjs"]);
  await G.planGuard(x);
  assert.equal(x.call.out.hookSpecificOutput, undefined);
  assert.match(x.call.out.systemMessage, /^plan-only: /);
});
