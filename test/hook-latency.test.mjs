// L2 part 4: hook latency budgets (02 §3). Each hook is spawned as the host
// spawns it and timed against `node -e 0` spawned the same way, alternating,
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
import { spawnSync } from "node:child_process";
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
