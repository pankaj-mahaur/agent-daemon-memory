// End-to-end routing loop: advice → invocation → correlation → stats.
// Subprocess pattern (HOME=tmp isolates the episodic DB per test).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../src/memory/sqlite.mjs";
import { writeRouteMap, globalRouteMapPath } from "../src/route-map.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.mjs");

function run(args, payload, home) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    child.stdout.on("data", c => stdout += c.toString());
    child.on("close", code => resolve({ code, stdout }));
    child.stdin.end(payload ? JSON.stringify(payload) : "");
  });
}

// Query and CLOSE before asserting — a throwing assert on an open handle
// leaves the tmp DB locked by this process and cleanup retry-spirals.
async function readRouteEvent(home, sessionId) {
  const db = await open({ dbPath: path.join(home, ".agent-daemon", "episodic.db") });
  try {
    return db.get("SELECT * FROM skill_route_events WHERE session_id = ?", [sessionId]);
  } finally {
    db.close();
  }
}

async function withTmp(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ad-route-corr-"));
  const project = path.join(root, "proj");
  await fs.mkdir(project, { recursive: true });
  try {
    await fn(root, project);
  } finally {
    try { await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* tmp */ }
  }
}
