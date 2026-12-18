// PL3: the default gate (auto) nudges once per session at the first write that crosses a threshold, with the reason in the line.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { gateFixture } from "../testkit/plan-gate.mjs";
import * as G from "../src/packs/plan/gate.mjs";
const F = gateFixture("plan-guard-nudge-");
after(F.cleanup);
const run = async (c, file, o) => {
  const x = c.write(file, o);
  await G.planGuard(x);
  return x.call.out;
};

test("5 files: nothing; the 6th: one nudge naming the reason; later writes: nothing", async () => {
  const c = F.fresh();
  for (let i = 1; i <= 5; i++) assert.equal(await run(c, `src/f${i}.mjs`), null, `write ${i}`);
  const out = await run(c, "src/f6.mjs");
  assert.match(out.systemMessage, /^plan: 6 files so far; no reviewed plan: .*plan`; snooze with .*plan snooze`\.$/);
  assert.equal(out.hookSpecificOutput, undefined, "a nudge decides nothing");
  assert.equal(await run(c, "src/f7.mjs"), null, "once per session");
});

test("a config path or a second package crosses at once; docs and tests never count", async () => {
  const c = F.fresh();
  assert.match((await run(c, "tsconfig.json")).systemMessage, /config or schema path \(tsconfig\.json\)/);
  const d = F.fresh();
  for (let i = 1; i <= 8; i++) assert.equal(await run(d, `docs/p${i}.md`), null);
  for (let i = 1; i <= 8; i++) assert.equal(await run(d, `test/t${i}.test.mjs`), null);
  const e = F.fresh();
  assert.equal(await run(e, "packages/a/x.mjs"), null);
  assert.match((await run(e, "packages/b/y.mjs")).systemMessage, /2 packages so far/);
});

test("rewriting the same file is one path; a path outside the project is ignored", async () => {
  const c = F.fresh();
  for (let i = 0; i < 10; i++) assert.equal(await run(c, "src/same.mjs"), null);
  assert.equal(await run(c, "../outside.mjs"), null);
  assert.deepEqual(G.readGate(c.root, c.session).paths, ["src/same.mjs"]);
});

test("an approved plan: no nudge; one drift nudge for a write outside its list", async () => {
  const c = F.fresh();
  const { approvePlan } = await import("../src/packs/plan/approve-hook.mjs");
  const { planCode } = await import("../src/packs/plan/approval.mjs");
  const rec = c.plan(["src/*.mjs", "src/deep/**"]);
  assert.equal(approvePlan({ root: c.root, project: c.project, session: c.session, prefix: planCode(c.root, rec.hash) }).ok, true);
  for (let i = 1; i <= 7; i++) assert.equal(await run(c, `src/f${i}.mjs`), null);
  assert.equal(await run(c, "src/deep/x/y.mjs"), null);
  assert.match((await run(c, "web/app.mjs")).systemMessage, /web\/app\.mjs is not in the approved plan's file list/);
  assert.equal(await run(c, "web/other.mjs"), null, "the drift nudge is once");
});

test("a Stop that saw 300+ changed lines makes the next write nudge with the line count", async () => {
  const c = F.fresh();
  const g = G.readGate(c.root, c.session);
  G.writeGate(c.root, c.session, { ...g, lines: 420 });
  assert.match((await run(c, "src/one.mjs")).systemMessage, /420 changed lines/);
});
