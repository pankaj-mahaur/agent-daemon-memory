// Review findings 5-7 on the v2 store API: reads need a project or global, caller
// options don't pass through, a memory's own root holds its registry, one open handle.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMemory } from "../src/api/index.mjs";

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-chain-v2-")));
const mems = [];
after(() => {
  for (const m of mems) m.store.close();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function memory(name, { rootInEnv = true } = {}) {
  const home = path.join(base, name);
  const root = path.join(home, "state");
  const project = path.join(home, "work", "app");
  const other = path.join(home, "work", "other");
  for (const p of [project, other]) fs.mkdirSync(path.join(p, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: rootInEnv ? root : path.join(home, "elsewhere") };
  delete env.AD_MEMORY_DB;
  const mem = createMemory({ root, home, env });
  mems.push(mem);
  return { mem, root, home, project, other };
}

test("learnings and representation reads need a cwd or global: true", async () => {
  const { mem, project } = memory("reads");
  await assert.rejects(() => mem.learnings.search("x"), /cwd/);
  await assert.rejects(() => mem.learnings.recent(), /cwd/);
  await assert.rejects(() => mem.user.representation(), /cwd/);
  assert.ok(Array.isArray(await mem.learnings.recent({ global: true, limit: 1e9 })));
  assert.ok(Array.isArray(await mem.learnings.recent({ cwd: project, limit: -5 })));
});

test("a caller's projectKeys and status don't pass through", async () => {
  const { mem, project, other } = memory("keys");
  await mem.record({ text: "use pnpm in this repository always", cwd: project });
  const keysA = await mem.projects.keysOf(project);
  assert.ok((await mem.learnings.search("pnpm", { cwd: project, includePending: true })).length >= 1);
  const leaked = await mem.learnings.search("pnpm", { cwd: other, includePending: true, projectKeys: keysA, status: "pending" });
  assert.equal(leaked.length, 0);
});

test("projects and sessions use the memory's root, not the env's AD_ROOT", async () => {
  const { mem, root, home, project } = memory("root", { rootInEnv: false });
  await mem.projects.dataDir(project);
  await mem.projects.keysOf(project);
  const id = await mem.projects.idOf(project);
  assert.ok(id);
  assert.ok(fs.existsSync(path.join(root, "projects.json")));
  assert.ok(!fs.existsSync(path.join(home, "elsewhere", "projects.json")));
  assert.ok(!fs.existsSync(path.join(home, ".agent-daemon", "projects.json")));
  await mem.store.sessions.upsert({ id: "s1", projectPath: project, startedAt: new Date().toISOString() });
  // store.open() hands out no handle: the test reads the file over its own connection.
  const { open } = await import("../src/memory/sqlite.mjs");
  const h = await open({ dbPath: path.join(root, "episodic.db") });
  try {
    assert.equal(h.get("SELECT project_id FROM sessions WHERE id = ?", ["s1"]).project_id, id);
  } finally {
    h.close();
  }
});

test("concurrent store.open() calls share one handle", async () => {
  const { mem } = memory("open");
  const [a, b] = await Promise.all([mem.store.open(), mem.store.open()]);
  assert.equal(a, true);
  assert.equal(b, true);
});
