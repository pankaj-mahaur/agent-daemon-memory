// Hook latency for verify's hooks (the trust guard, the recorder), measured as in
// test/hook-latency.test.mjs: each hook is spawned as the host spawns it and timed against
// `node -e 0` spawned the same way, alternating; the check is on p50s, in-suite limit doubled.
//
// Apart from that file because together their spawned timings crowd CI's 180 s per-file limit
// on a slow Windows runner.

import { waitForRecallJobs } from "../testkit/recall-jobs.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { open } from "../src/memory/sqlite.mjs";
import { check, fixture, measure, verifyPayloads } from "../testkit/hook-latency.mjs";

test("verify hook latency (Claude Code, exec form): the plugin's PreToolUse hot path, the guard with a run active, the recorder", { timeout: 600_000 }, async (t) => {
  const fx = fixture();
  try {
    (await open({ dbPath: path.join(fx.root, "episodic.db"), noMigrate: false }))?.close();
    const floor = [process.execPath, ["-e", "0"], "", fx.env];
    const failed = [];
    for (const [label, event, payload, extra = [], budget = event] of verifyPayloads(fx.project)) {
      const m = measure([process.execPath, [HOOK_PATH, event, ...extra], JSON.stringify(payload), fx.env], floor);
      const res = check(budget, m, m.floor, `claude${label}`);
      t.diagnostic(res.line);
      if (!res.ok) failed.push(res.line);
    }
    assert.deepEqual(failed, []);
  } finally {
    await waitForRecallJobs(fx.root);
    fs.rmSync(fx.home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
