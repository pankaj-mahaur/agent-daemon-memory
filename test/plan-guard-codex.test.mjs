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

test("plan-only on Codex: the line is shown once per session, and an ignored one counts like the ask", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  const first = call(c, ["src/a.mjs"]);
  await G.planGuard(first);
  assert.match(first.call.out.systemMessage, /^plan-only: /);
  const second = call(c, ["src/b.mjs"]);
  await G.planGuard(second);
  assert.equal(second.call.out, null, "once per session");
  assert.equal(G.readGate(c.root, c.session).asked, true);
  assert.equal(G.ignoredCount(c.root, c.project), 0);
  await G.planStop(c.stop());
  assert.equal(G.ignoredCount(c.root, c.project), 1, "an ignored line counts");
  await G.planStop(c.stop());
  assert.equal(G.ignoredCount(c.root, c.project), 1, "once");
});

test("plan-only on Codex: a plan written after the line turns the count into a reset", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  await G.planGuard(call(c, ["src/a.mjs"]));
  await G.planStop(c.stop());
  assert.equal(G.ignoredCount(c.root, c.project), 1);
  c.plan(["src/*.mjs"]);
  await G.planStop(c.stop());
  assert.equal(G.ignoredCount(c.root, c.project), 0);
});
