// L2 part 4: hook latency budgets (02 §3). Each hook is spawned as the host
// spawns it and timed against `node -e 0` spawned the same way, alternating,
// (The launcher and Codex-through-pwsh budgets are in hook-latency-launcher.test.mjs and
// hook-latency-codex.test.mjs: one file each, so each stays inside CI's per-file limit.)
// so both see the same machine load; the check is on p50s.
//
//   budget (ms)                    Linux  macOS  Windows
//   tool.before                     150    200    400
//   session.start, prompt.submit    250    350    900
//
// A budget is node's start (the reference floor below) plus the hook's own
// work. What is checked is that work: the hook's p50 minus the floor's p50,
// against budget − reference floor, scaled up by measured floor / reference
// floor on a slower runner (never down: a hook's fixed costs, SQLite and git,
// don't shrink with a fast node start). Codex on Windows runs every hook
// through `pwsh -NoProfile -Command`, which alone costs over a second (S-PERF),
// so there the floor is `pwsh -NoProfile -Command "& node -e 0"`, and the same
// allowance applies to the hook's work on top of it.
//
// Strict (the CI "hook budgets" step, run serially): AD_HOOK_LATENCY=strict.
// Inside the parallel suite the limit is doubled: other test files load the
// machine in bursts the alternation can't fully cancel.
import { waitForRecallJobs } from "../testkit/recall-jobs.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { open } from "../src/memory/sqlite.mjs";
import { check, fixture, measure, payloads } from "../testkit/hook-latency.mjs";

test("hook latency (Claude Code, exec form): p50 within the budget's ratio to node -e 0", { timeout: 600_000 }, async (t) => {
  const fx = fixture();
  try {
    // A store at this ad's version, as after any session: the hooks open it.
    (await open({ dbPath: path.join(fx.root, "episodic.db"), noMigrate: false }))?.close();
    const floor = [process.execPath, ["-e", "0"], "", fx.env];
    const failed = [];
    for (const [label, event, payload, extra = [], budget = event] of payloads(fx.project)) {
      const m = measure([process.execPath, [HOOK_PATH, event, ...extra], JSON.stringify(payload), fx.env], floor);
      const res = check(budget, m, m.floor, `claude${label}`);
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
