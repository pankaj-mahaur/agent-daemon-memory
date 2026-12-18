// PL3: everything fails open: a corrupt gate record, a corrupt plan or mode record, no git, no time left, a broken input.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileOf } from "../src/work-mode-core.mjs";
const F = gateFixture("plan-failopen-");
after(F.cleanup);

test("a corrupt gate record reads as fresh", async () => {
  const c = F.fresh();
  await G.planGuard(c.write("src/a.mjs"));
  const dir = path.join(c.root, "state", "packs", "gate");
  for (const f of fs.readdirSync(dir)) fs.writeFileSync(path.join(dir, f), "{not json");
  const x = c.write("src/b.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out, null);
  assert.deepEqual(G.readGate(c.root, c.session).paths, ["src/b.mjs"]);
});

test("a corrupt mode record: the gate does not assume plan-only (no ask)", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  fs.writeFileSync(fileOf(c.session, c.root), "{bad");
  const x = c.write("src/a.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out, null);
});

test("a corrupt plan record: no approved plan, nothing thrown", async () => {
  const c = F.fresh();
  const rec = c.plan(["src/a.mjs"]);
  const f = fs.readdirSync(path.join(c.root, "memory", "plans", c.project)).find((n) => n.startsWith(rec.id));
  fs.writeFileSync(path.join(c.root, "memory", "plans", c.project, f), "{broken");
  const x = c.write("src/a.mjs");
  await G.planGuard(x);
  assert.equal(x.call.out, null);
});

test("no git, no time left, a broken input: Stop answers nothing and does not throw", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  assert.equal(await G.planStop(c.stop({ deadline: Date.now() - 1 })), null);
  assert.equal(await G.planStop({ input: null }), null);
  assert.equal(await G.planStop({}), null);
  const x = { call: { input: { session_id: c.session, tool_name: "Write", tool_input: { file_path: 42 } }, host: "claude", out: null }, projectDir: () => { throw new Error("boom"); }, env: c.env, log: async () => {} };
  await G.planGuard(x);
  assert.equal(x.call.out, null);
});

test("no session id or a decision made before it: the guard does nothing", async () => {
  const c = F.fresh();
  const x = c.write("tsconfig.json");
  x.call.input.session_id = undefined;
  await G.planGuard(x);
  assert.equal(x.call.out, null);
  const y = c.write("tsconfig.json");
  y.call.out = { hookSpecificOutput: { permissionDecision: "deny" } };
  await G.planGuard(y);
  assert.equal(y.call.out.hookSpecificOutput.permissionDecision, "deny");
});

test("an unwritable gate state: no ask, no nudge and no block (it would repeat every turn)", async () => {
  const c = F.fresh({ modes: ["plan-only"] });
  fs.mkdirSync(path.join(c.root, "state", "packs"), { recursive: true });
  fs.writeFileSync(path.join(c.root, "state", "packs", "gate"), "a file where the folder goes");
  for (let i = 1; i <= 7; i++) {
    const x = c.write(`src/f${i}.mjs`);
    await G.planGuard(x);
    assert.equal(x.call.out, null, `write ${i}`);
  }
  assert.equal(await G.planStop(c.stop()), null);
});
