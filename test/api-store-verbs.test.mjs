// API v2 store verbs: each new createMemory() function round-trips against its own temp
// root, and two memories on two roots never see each other's rows (no process singleton).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMemory } from "../src/api/index.mjs";

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-api-verbs-")));
const mems = [];
after(() => {
  for (const m of mems) m.store.close();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function memory(name) {
  const home = path.join(base, name);
  const root = path.join(home, ".agent-daemon");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
  delete env.AD_MEMORY_DB;
  const mem = createMemory({ root, home, env });
  mems.push(mem);
  return { mem, root, home, project };
}

test("store.sessions: upsert, digest info, isDigested, latestDigestedAt, settled statuses", async () => {
  const { mem, project } = memory("sessions");
  assert.ok(mem.store.sessions.settledStatuses.includes("digested"));
  assert.ok(Object.isFrozen(mem.store.sessions.settledStatuses));
  assert.equal(await mem.store.sessions.digestInfo("none"), null);
  await mem.store.sessions.upsert({ id: "s1", projectPath: project, startedAt: new Date().toISOString(), digestStatus: "pending" });
  assert.equal(await mem.store.sessions.isDigested("s1"), false);
  await mem.store.sessions.upsert({ id: "s1", projectPath: project, startedAt: new Date().toISOString(), digestStatus: "digested" });
  const info = await mem.store.sessions.digestInfo("s1");
  assert.equal(info.status, "digested");
  assert.equal(await mem.store.sessions.isDigested("s1"), true);
  const latest = await mem.store.sessions.latestDigestedAt({ cwd: project });
  assert.equal(latest, info.digestedAt);
});

test("skills: recordExecution, sample, needingEvolution", async () => {
  const { mem, project } = memory("skills");
  await mem.store.sessions.upsert({ id: "s1", projectPath: project, startedAt: new Date().toISOString() });
  for (let i = 0; i < 3; i++) {
    assert.ok(await mem.skills.recordExecution({ sessionId: "s1", skillName: "tdd", succeeded: false, failureReason: "wrong" }));
  }
  await mem.skills.recordExecution({ sessionId: "s1", skillName: "tdd", succeeded: true });
  const rows = await mem.skills.sample({ skillName: "tdd", total: 10 });
  assert.equal(rows.length, 4);
  assert.equal(rows[0].succeeded, 0, "failures first");
  assert.deepEqual(await mem.skills.needingEvolution({ minFailures: 3 }), [{ skill_name: "tdd", failure_count: 3 }]);
  assert.deepEqual(await mem.skills.needingEvolution({ minFailures: 4 }), []);
});

test("routeAdvice: record, correlate, stats", async () => {
  const { mem, project } = memory("route");
  await mem.routeAdvice.record({ sessionId: "s1", cwd: project, recommendedCapability: "tdd", taskSize: "medium" });
  assert.equal(await mem.routeAdvice.correlate({ sessionId: "s1", skillName: "tdd" }), "followed");
  assert.equal(await mem.routeAdvice.correlate({ sessionId: "s1", skillName: "tdd" }), null);
  const s = await mem.routeAdvice.stats({ days: 7 });
  assert.equal(s.totals.advised, 1);
  assert.equal(s.totals.followed, 1);
});

test("stats, learnings.search/recent and user.representation read this memory's notes", async () => {
  const { mem, project } = memory("learn");
  const id = await mem.record({ text: "use pnpm, not npm, in this repo", cwd: project, origin: "user", provenance: "prompt" });
  assert.ok(id);
  const st = await mem.stats({ cwd: project });
  assert.equal(st.driver, true);
  assert.equal(st.counts.learnings, 1);
  assert.equal(typeof st.project.learnings, "number");
  assert.equal((await mem.stats()).project, null);
  // Pending notes are served to the project's own reader with includePending.
  const hits = await mem.learnings.search("pnpm", { cwd: project, includePending: true });
  assert.equal(hits.length, 1);
  assert.match(hits[0].text, /pnpm/);
  assert.ok(Array.isArray(await mem.learnings.recent({ cwd: project })));
  // Only notes in use make a profile: a pending one doesn't, so it is empty (null / "").
  assert.equal(await mem.user.representation({ cwd: project }), null);
  assert.equal(await mem.user.representation({ cwd: project, format: "markdown" }), "");
});

test("two memories on two roots keep their own rows", async () => {
  const a = memory("iso-a");
  const b = memory("iso-b");
  await a.mem.store.sessions.upsert({ id: "only-a", projectPath: a.project, startedAt: new Date().toISOString(), digestStatus: "digested" });
  assert.equal(await a.mem.store.sessions.isDigested("only-a"), true);
  assert.equal(await b.mem.store.sessions.isDigested("only-a"), false);
  assert.equal((await b.mem.stats()).counts.sessions, 0);
});

test("projects: slugOf, dataDir, ensureIgnore, markOwnFolder, ownFolderIsUsers", async () => {
  const { mem, project, root } = memory("proj");
  assert.equal(typeof mem.projects.slugOf(project), "string");
  assert.equal(mem.projects.slugOf(project), mem.projects.slugOf(project + path.sep));
  const outside = await mem.projects.dataDir(project);
  assert.ok(outside.startsWith(root), `capture outside the repo: ${outside}`);
  fs.mkdirSync(path.join(project, ".agent-daemon"));
  assert.equal(await mem.projects.ownFolderIsUsers(project), false);
  await mem.projects.markOwnFolder(project);
  assert.equal(await mem.projects.ownFolderIsUsers(project), true);
  assert.equal(await mem.projects.dataDir(project), path.join(project, ".agent-daemon"));
  const dir = path.join(project, ".agent-daemon");
  assert.equal(mem.projects.ensureIgnore(dir), true);
  assert.equal(mem.projects.ensureIgnore(dir), false, "an existing ignore file is left alone");
  assert.ok(fs.existsSync(path.join(dir, ".gitignore")));
});
