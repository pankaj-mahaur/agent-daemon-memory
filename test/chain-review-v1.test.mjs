// Review findings 1-4 on the v1 dispatch chain (overlapping in-process hooks, a cached
// null store handle, --ad-only entries counted as memory steps, a never-expiring cache).
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "ad-chain-v1-"));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.AD_ROOT = path.join(home, ".agent-daemon");
delete process.env.CLAUDE_PROJECT_DIR;
for (const k of ["AD_HOOK_HOST", "AD_HOOK_NO_MIGRATE", "AD_HOOK_EVENT"]) delete process.env[k];

const { dispatchHook } = await import("../src/hooks/dispatch.mjs");
const ep = await import("../src/memory/episodic.mjs");
const sqlite = await import("../src/memory/sqlite.mjs");
const routes = await import("../src/hooks/routes.mjs");
const projects = await import("../src/memory/projects.mjs");

test("overlapping dispatchHook calls leave the caller's env as it was", async () => {
  const a = dispatchHook("session.start", { cwd: home, session_id: "a" }, { host: "cursor" });
  const b = dispatchHook("prompt.submit", { cwd: home, prompt: "hello there", session_id: "b" }, {});
  await Promise.all([a, b]);
  for (const k of ["AD_HOOK_HOST", "AD_HOOK_NO_MIGRATE", "AD_HOOK_EVENT"]) assert.equal(process.env[k], undefined, k);
});

test("db() reaches a store that appears after a no-migrate open found none", async () => {
  ep.closeDb();
  const dbFile = path.join(process.env.AD_ROOT, "episodic.db");
  if (fs.existsSync(dbFile)) return; // the store already exists here; nothing to prove
  process.env.AD_HOOK_NO_MIGRATE = "1";
  try {
    assert.equal(await ep.db(), null);
  } finally {
    delete process.env.AD_HOOK_NO_MIGRATE;
  }
  const h = await sqlite.open({ noMigrate: false });
  h.close();
  assert.ok(await ep.db());
  ep.closeDb();
});

test("--ad-only entries don't count as ad running memory steps", () => {
  const h = fs.mkdtempSync(path.join(home, "h2-"));
  const script = path.join(h, "ad", "runtime", "bin", "hook.mjs");
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, "");
  const hooks = {
    SessionStart: [{ hooks: [{ type: "command", command: "node", args: [script, "session.start", "--ad-only"] }] }],
    UserPromptSubmit: [{ hooks: [{ type: "command", command: "node", args: [script, "prompt.submit", "--ad-only"] }] }],
  };
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(h, ".claude", "settings.json"), JSON.stringify({ hooks }));
  const opts = { home: h, env: { CLAUDE_CONFIG_DIR: path.join(h, ".claude") }, cwd: null };
  for (const s of ["session-start", "user-prompt-extract", "query-retrieve"]) assert.equal(routes.adStepInClaudeSettings(s, opts), false, s);
  assert.deepEqual(routes.duplicateSteps([{ name: "a", hooks }, { name: "b", hooks }]), []);
});

test("ownFolderIsUsers' cache expires", () => {
  const dir = fs.mkdtempSync(path.join(home, "proj-"));
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    assert.equal(projects.markOwnFolder(dir), true);
    assert.equal(projects.ownFolderIsUsers(dir), true);
    projects.transactRegistry((reg) => {
      for (const e of reg.projects) e.ownFolders = [];
      return true;
    });
    assert.equal(projects.ownFolderIsUsers(dir), true); // cached
    mock.timers.tick(projects.OWN_CACHE_MS + 1);
    assert.equal(projects.ownFolderIsUsers(dir), false);
  } finally {
    mock.timers.reset();
  }
});
