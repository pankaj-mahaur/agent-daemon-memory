// L3 hook latency: the same budgets through the stable launcher, the extra module load included.
// Method and budgets: test/hook-latency.test.mjs. Its own file so it has CI's per-file time to itself.
import { waitForRecallJobs } from "../testkit/recall-jobs.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { open } from "../src/memory/sqlite.mjs";
import { check, fixture, measure, payloads } from "../testkit/hook-latency.mjs";

test("hook latency through the stable launcher (L3): the same budgets, the extra module load included", { timeout: 600_000 }, async (t) => {
  const fx = fixture();
  try {
    (await open({ dbPath: path.join(fx.root, "episodic.db"), noMigrate: false }))?.close();
    // The launcher folder as install writes it, with this checkout registered as the clone dist.
    const { installLauncher, makeContext } = await import("../src/memory-install/install.mjs");
    const runtime = path.resolve(path.dirname(HOOK_PATH), "..");
    installLauncher(makeContext({ env: fx.env, home: fx.home, root: fx.root, packageRoot: runtime, viaLauncher: false, out: () => {} }));
    const launcher = path.join(fx.root, "memory", "launch", "run.mjs");
    const floor = [process.execPath, ["-e", "0"], "", fx.env];
    const failed = [];
    for (const [label, event, payload] of payloads(fx.project).filter((p) => p.length === 3)) {
      const m = measure([process.execPath, [launcher, "hook", event, "--host", "claude-code"], JSON.stringify(payload), fx.env], floor);
      const res = check(event, m, m.floor, `launcher${label}`);
      t.diagnostic(res.line);
      if (!res.ok) failed.push(res.line);
    }
    assert.deepEqual(failed, []);
  } finally {
    // L6: session start starts the repo-context job, whose git may still hold the project folder.
    await waitForRecallJobs(fx.root);
    fs.rmSync(fx.home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
