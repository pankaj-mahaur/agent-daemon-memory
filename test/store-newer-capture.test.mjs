// A store at a newer schema version: the MCP record tools hold the note in the project's
// journal instead of erroring, and nothing writes the store. Temp HOME and AD_ROOT only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-newer-cap-"));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_HOOK_NO_MIGRATE", "AD_HOOK_HOST"]) delete process.env[k];
after(() => fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const { open, defaultDbPath, SCHEMA_VERSION } = await import("../src/memory/sqlite.mjs");
const { captureExplicit, createLimiter } = await import("../src/memory/capture.mjs");
const { journalPath } = await import("../src/hooks/journal.mjs");

test("record tool on a newer store: journaled, the store untouched", async () => {
  const dbPath = defaultDbPath();
  const db = await open({ dbPath, noMigrate: false });
  db.raw.exec(`INSERT INTO schema_version (version) VALUES (${SCHEMA_VERSION + 1})`);
  db.close();
  const before = fs.readFileSync(dbPath).toString("base64");
  const dir = path.join(HOME, "work", "app");
  fs.mkdirSync(dir, { recursive: true });
  const r = await captureExplicit({ kind: "learning", fields: { text: "this repo uses pnpm workspaces", kind: "decision" }, scope: { kind: "project", dir, keys: ["app"], source: "arg" }, mode: "tools", limiter: createLimiter() });
  assert.equal(r.status, "journaled", r.message);
  assert.match(fs.readFileSync(journalPath(dir), "utf8"), /pnpm workspaces/);
  assert.equal(fs.readFileSync(dbPath).toString("base64"), before);
});
