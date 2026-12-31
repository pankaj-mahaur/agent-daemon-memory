// packs-2 P0.1a: runSessionStart's tail hook list. The pack group (P0.3) is its only default hook and says nothing while no pack has
// a line, so the output is what it was; these tests pass their own `tail`. A tail hook's lines come after the token budget, so capTokens never sees them.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSessionStart } from "../src/session-start.mjs";
import { SESSION_START_TAIL } from "../src/hooks/step-table.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";
import { closeDb } from "../src/memory/episodic.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ss-tail-")));
after(() => {
  closeDb(); // the store a start opened holds its file: Windows will not remove the folder under it
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
delete process.env.AD_TOOL_SHELL;
const project = path.join(home, "work", "app");
fs.mkdirSync(path.join(project, ".git"), { recursive: true });

async function start(opts = {}) {
  assertFakeHome("the session-start tail test");
  const out = [];
  await runSessionStart({ cwd: project, outputJson: true, sessionId: "s1", source: "startup", write: (t) => out.push(t), recall: false, ...opts });
  return JSON.parse(out.join(""));
}

test("session-start-tail: no hook, no change; a hook's lines come last, after the budget; a throwing hook adds nothing", async () => {
  assert.deepEqual(SESSION_START_TAIL.map((h) => h.name), ["packs-group", "guide", "wrapup-waiting", "skill-index-refresh"], "the pack group, the guide, the line about a session nobody wrapped up, then the skill index's builder (it adds no text): the only default tail hooks (test/session-start-groups.test.mjs)");
  const none = await start();
  const seen = [];
  const hook = (name, run) => ({ name, run });
  const out = await start({
    tail: [
      hook("one", async ({ text }) => (seen.push(text), "tail line one")),
      hook("boom", async () => { throw new Error("x"); }),
      hook("empty", async () => "  "),
      hook("two", async ({ text }) => (seen.push(text), "tail line two")),
    ],
  });
  const base = none.hookSpecificOutput.additionalContext;
  const text = out.hookSpecificOutput.additionalContext;
  assert.ok(text.startsWith(base), "the budgeted output is untouched");
  assert.equal(text.slice(base.length).replace(/^\n/, ""), "tail line one\ntail line two");
  assert.equal(seen[0], base, "the first hook sees the budgeted text");
  assert.equal(seen[1], `${base}\ntail line one`.replace(/^\n/, ""), "the second sees what the first added");
  assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
});

test("session-start-tail: lines far over the budget are not cut", async () => {
  const long = `pack ${"x".repeat(6000)}`;
  const out = await start({ tail: [{ name: "long", run: async () => long }] });
  assert.ok(out.hookSpecificOutput.additionalContext.endsWith(long));
});

test("session-start-tail: a slow hook is cut off at its cap and adds nothing; the ones after it still run", async () => {
  const t = Date.now();
  const out = await start({ tail: [{ name: "slow", run: () => new Promise((r) => setTimeout(r, 30_000, "never shown")) }, { name: "quick", run: async () => "quick line" }] });
  assert.ok(Date.now() - t < 10_000, "did not wait for the slow hook");
  const text = out.hookSpecificOutput.additionalContext;
  assert.ok(!text.includes("never shown") && text.endsWith("quick line"));
});
