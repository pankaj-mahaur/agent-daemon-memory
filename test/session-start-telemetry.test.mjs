// Session start keeps its SQLite retrieval_events row (source session-start), which recall
// doctor and stats() read, and writes no telemetry file under the repository.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-ss-tel-"));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST"]) delete process.env[k];

const ep = await import("../src/memory/episodic.mjs");
const { recordSessionStartTelemetry } = await import("../src/session-start.mjs");
after(() => {
  ep.closeDb();
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test("the session-start row lands in retrieval_events; nothing is written under the repo", async () => {
  const cwd = path.join(HOME, "work", "app");
  fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
  await recordSessionStartTelemetry({ cwd, sessionId: "s1" }, [{ label: "brief", bytesIn: 300, bytesKept: 200, truncated: true }]);
  const handle = await ep.db();
  const row = handle.get("SELECT source, considered_bytes AS c, injected_bytes AS i, truncated AS t FROM retrieval_events ORDER BY id DESC LIMIT 1");
  assert.deepEqual({ ...row }, { source: "session-start", c: 300, i: 200, t: 1 });
  assert.ok(!fs.existsSync(path.join(cwd, ".agent-daemon")), "no telemetry folder in the repo");
});
