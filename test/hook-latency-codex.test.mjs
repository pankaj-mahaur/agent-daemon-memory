// Hook latency for the Codex host on Windows, where every hook runs through pwsh.
// Method and budgets: test/hook-latency.test.mjs. Its own file (the slowest of the three, ~80 s on
// a Windows runner) so it has CI's per-file time to itself.
import { waitForRecallJobs } from "../testkit/recall-jobs.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { open } from "../src/memory/sqlite.mjs";
import { check, fixture, measure, payloads } from "../testkit/hook-latency.mjs";

const hasPwsh = process.platform === "win32" && spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"], { windowsHide: true }).status === 0;

test("hook latency (Codex on Windows, through pwsh): p50 within the budget's ratio to pwsh running node -e 0", { skip: !hasPwsh && "Windows with pwsh only", timeout: 900_000 }, async (t) => {
  const fx = fixture();
  try {
    (await open({ dbPath: path.join(fx.root, "episodic.db"), noMigrate: false }))?.close();
    const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
    const floor = ["pwsh", ["-NoProfile", "-Command", `& ${q(process.execPath)} -e 0`], "", fx.env];
    const node = [process.execPath, ["-e", "0"], "", fx.env];
    const nodeFloor = measure(node, node).floor;
    const failed = [];
    for (const [label, event, payload] of payloads(fx.project).filter((p) => p.length === 3)) {
      const hook = ["pwsh", ["-NoProfile", "-Command", `& ${q(process.execPath)} ${q(HOOK_PATH)} ${event} --host ad`], JSON.stringify({ ...payload, turn_id: "t" }), fx.env];
      const res = check(event, measure(hook, floor), nodeFloor, `codex${label}`);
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
