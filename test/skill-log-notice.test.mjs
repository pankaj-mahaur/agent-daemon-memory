// packs-2 E1 / D3: the one-time notice. It is the session-start group's `notice` slot: not shown until the log has recorded something, shown
// once when it goes out, never again, and never with the log off. The group costs a start nothing while there is no notice.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { NOTICE_MARKER, NOTICE_TEXT, ACTIVE_MARKER, noticeAvailable, noticeLine } from "../src/packs/evolve/notice.mjs";
import { refreshTail, skillLogStep } from "../src/packs/evolve/hooks.mjs";
import { renderPackGroup } from "../src/packs/session-group.mjs";

const fixtures = [];
after(() => fixtures.forEach((f) => f.cleanup()));
const state = (f, name) => path.join(f.root, "state", "packs", name);
// Only a root of this test's own can be checked for "no marker yet" (an agent shell shares one root across test files).
const own = () => {
  const f = skillFixture();
  fixtures.push(f);
  for (const m of [ACTIVE_MARKER, NOTICE_MARKER]) fs.rmSync(state(f, m), { force: true });
  f.skill("alpha", "Use when alpha work happens");
  return f;
};
// (a fire is logged only for a skill the index knows)
const indexed = (f) => refreshTail({ opts: { cwd: f.project }, env: f.env });
const OWN_ROOT = process.env.AD_SKL_FORCE_OWN === "1" || (() => { const f = skillFixture(); const ok = f.root === f.env.AD_ROOT; f.cleanup(); return ok; })();

test("nothing recorded: no notice, and no line for the group", { skip: !OWN_ROOT && "shared ad root here (agent shell): the matrix runs this" }, async () => {
  const f = own();
  assert.equal(noticeAvailable(f.env), false);
  assert.equal(await noticeLine.run({ env: f.env }), null);
});

test("after the first recorded line the notice shows, once, and says what the log keeps", { skip: !OWN_ROOT && "shared ad root here (agent shell): the matrix runs this" }, async () => {
  const f = own();
  await indexed(f);
  await skillLogStep({ input: payloads.skillTool(f, "n1", "alpha"), host: "claude", env: f.env });
  assert.ok(fs.existsSync(state(f, ACTIVE_MARKER)), "the first line leaves the marker");
  assert.equal(noticeAvailable(f.env), true);
  const line = await noticeLine.run({ env: f.env });
  assert.equal(line.full, NOTICE_TEXT);
  assert.match(NOTICE_TEXT, /hashes and skill names only/);
  assert.match(NOTICE_TEXT, /evolve\.log=off/);
  assert.equal(fs.existsSync(state(f, NOTICE_MARKER)), false, "not marked shown until it really went out");
  line.commit();
  assert.ok(fs.existsSync(state(f, NOTICE_MARKER)));
  assert.equal(noticeAvailable(f.env), false);
  assert.equal(await noticeLine.run({ env: f.env }), null);
});

test("through the group: the header and the notice go out once; the second start is quiet", { skip: !OWN_ROOT && "shared ad root here (agent shell): the matrix runs this" }, async () => {
  const f = own();
  await indexed(f);
  await skillLogStep({ input: payloads.skillTool(f, "n2", "alpha"), host: "claude", env: f.env });
  // (`has` reads the process env, where this test's root is not: the group is asked without it, as the line itself is tested above.)
  const provider = [{ pack: "evolve", item: { ...noticeLine, has: undefined, run: (ctx) => noticeLine.run({ ...ctx, env: f.env }) } }];
  const first = await renderPackGroup({ cwd: f.project, sessionId: "grp-1", source: "startup", env: f.env, providers: provider, claim: false });
  assert.match(first ?? "", /Notes from earlier sessions/);
  assert.match(first ?? "", /skill usage log on: hashes and skill names only/);
  const second = await renderPackGroup({ cwd: f.project, sessionId: "grp-2", source: "startup", env: f.env, providers: provider, claim: false });
  assert.equal(second, null);
});

test("with the log off there is no notice, even after something was recorded", { skip: !OWN_ROOT && "shared ad root here (agent shell): the matrix runs this" }, async () => {
  const f = own();
  await indexed(f);
  await skillLogStep({ input: payloads.skillTool(f, "n3", "alpha"), host: "claude", env: f.env });
  assert.equal(noticeAvailable({ ...f.env, AD_EVOLVE_LOG: "off" }), false);
  assert.equal(await noticeLine.run({ env: { ...f.env, AD_EVOLVE_LOG: "off" } }), null);
});

test("the pack registry carries the notice as the evolve pack's session line, with the cheap `has` check", async () => {
  const { fromPacks } = await import("../src/packs/registry.mjs");
  const row = fromPacks("sessionLines").find((x) => x.pack === "evolve");
  assert.ok(row, "the evolve pack has a session line");
  assert.equal(row.item.slot, "notice");
  assert.equal(typeof row.item.has, "function");
});
