// H2: SessionEnd (session.mark) does no git: it only stamps `endedAt` from a pointer file. With every git call sleeping 3 s it still ends
// inside the plan's 1.5 s budget, and the stamp lands.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { hookWorld } from "../testkit/handoff-hook-world.mjs";

const posix = process.platform !== "win32";
const w = hookWorld("handoff-end-budget-");
after(() => w.cleanup());

test("handoff-session-end-budget: no git at SessionEnd, the stamp lands, under 1.5 s with a slow git", { skip: !posix && "a git stand-in needs a POSIX shell" }, () => {
  w.run("stop", w.stopPayload("end-1"));
  const files = w.handoffFiles();
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(files[0], "utf8")).endedAt, null);
  const { ms, r } = w.run("session.mark", { session_id: "end-1", hook_event_name: "SessionEnd" }, { env: w.slow });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(ms < 1500, `SessionEnd took ${ms} ms`);
  assert.ok(JSON.parse(fs.readFileSync(files[0], "utf8")).endedAt > 0);
});
