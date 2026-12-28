// A lesson verify offered is in the project's memory at once: a fresh session gets it, marked unreviewed.
// Accepted by the user (through the review service, as `review` does), it loses the mark.
// Temp HOME and AD_ROOT only. (The offer itself: verify-lessons.test.mjs.)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-lessons-recall-")));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_HOOK_NO_MIGRATE", "AD_HOOK_HOST", "AD_SESSION_ID"]) delete process.env[k];
// The store stays open in this process: close it first (Windows can not delete an open file).
after(async () => {
  try {
    (await import("../src/memory/episodic.mjs")).closeDb();
  } catch {
    // never opened
  }
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
});

const { acceptLearnings } = await import("../testkit/memory-trust.mjs");
const { writeEvidence } = await import("../src/verify/evidence.mjs");
const { offerLessons } = await import("../src/verify/lessons.mjs");
const { db } = await import("../src/memory/episodic.mjs");

const SRC = (f) => pathToFileURL(fileURLToPath(new URL(`../src/${f}`, import.meta.url))).href;
const DAY = 24 * 3600 * 1000;

// A new session: a new process that asks this project's memory what it knows.
function freshSession(project, query) {
  const code = `
    const { hookProjectKeys } = await import(${JSON.stringify(SRC("memory/scope.mjs"))});
    const { createMemoryService } = await import(${JSON.stringify(SRC("memory/service.mjs"))});
    const { renderLearnings } = await import(${JSON.stringify(SRC("mcp/render.mjs"))});
    const project = ${JSON.stringify(project)};
    const keys = await hookProjectKeys(project, { env: process.env });
    const svc = createMemoryService({ scope: { kind: "project", dir: project, keys, source: "arg" } });
    console.log(JSON.stringify({ recent: renderLearnings(await svc.recent()), search: renderLearnings(await svc.search({ query: ${JSON.stringify(query)} })) }));
  `;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: outsideRunnerEnv({ home: HOME }), encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

test("a verify lesson: a new session's search and recent notes have it, marked unreviewed; accepted by the user, the mark is gone", async () => {
  const project = path.join(HOME, "work", "shop");
  fs.mkdirSync(project, { recursive: true });
  const fail = { technique: "unit-tests", id: "unit-tests", stack: "services/api", status: "fail", exitCode: 1, durationMs: 5, commands: [["npm", "test"]], cause: "service-down" };
  writeEvidence(project, [fail], { env: process.env, now: Date.now() - 2 * DAY, budget: "full" });
  writeEvidence(project, [fail], { env: process.env, now: Date.now() - 1 * DAY, budget: "full" });
  const offered = await offerLessons({ cwd: project, env: process.env });
  assert.equal(offered.offered.length, 1);
  const lesson = offered.offered[0];
  assert.match(lesson, /Unit tests in services\/api failed in 2 verify runs because a service it needs/);

  // Nobody reviewed it: in use, and both pull tools say so.
  let s = freshSession(project, "unit tests service verify");
  assert.match(s.search, /\(unreviewed\)/);
  assert.match(s.search, /service it needs/);
  assert.match(s.recent, /\(unreviewed\).*service it needs/);

  // The user accepts it, as the review service does for `review`.
  const handle = await db();
  const row = handle.get("SELECT id, status FROM learnings WHERE text = ?", [lesson]);
  assert.equal(row.status, "pending");
  acceptLearnings(handle, [row.id]);
  assert.equal(handle.get("SELECT status FROM learnings WHERE id = ?", [row.id]).status, "active");

  s = freshSession(project, "unit tests service verify");
  assert.match(s.recent, /Unit tests in services\/api failed in 2 verify runs because a service it needs/);
  assert.doesNotMatch(s.search + s.recent, /\(unreviewed\)/);
  assert.match(s.search, /service it needs/);
  // another project's session doesn't see it
  const other = path.join(HOME, "work", "blog");
  fs.mkdirSync(other, { recursive: true });
  assert.doesNotMatch(freshSession(other, "unit tests service verify").recent, /service it needs/);
});
