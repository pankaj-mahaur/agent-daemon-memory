// packs-2 E1 review: skills_insights over the wire. The server binds the folder and refuses an unbound one before the tool runs (the contract:
// `call(args, { cwd })` only ever gets a bound project); a bound server answers.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { driveServer } from "../testkit/mcp-client.mjs";

const HOME = await fs.mkdtemp(path.join(os.tmpdir(), "ad-insights-unbound-"));
const PROJ = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ad-insights-unbound-work-")), "proj");
await fs.mkdir(path.join(PROJ, ".git"), { recursive: true });
const ENV = { ...process.env, HOME, USERPROFILE: HOME, AD_ROOT: path.join(HOME, ".agent-daemon"), AD_MEMORY_DB: undefined, AD_MEMORY_PROJECT: undefined, CLAUDE_PROJECT_DIR: undefined };
after(async () => {
  for (const d of [HOME, path.dirname(PROJ)]) await fs.rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } };
const CALL = { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "skills_insights", arguments: {} } };
const text = (r) => r?.result?.content?.[0]?.text ?? "";

test("an unbound server refuses skills_insights before the tool runs", async () => {
  const r = await driveServer(ENV, [INIT, CALL], 8000, { cwd: HOME });
  assert.match(text(r[2]), /isn't bound to a project/);
});

test("a bound server lists it and answers (no usage recorded yet)", async () => {
  const r = await driveServer(ENV, [INIT, { jsonrpc: "2.0", id: 3, method: "tools/list" }, CALL], 8000, { args: ["--project", PROJ] });
  assert.ok((r[3].result?.tools ?? []).some((t) => t.name === "skills_insights"));
  assert.ok(text(r[2]).length > 0);
  assert.doesNotMatch(text(r[2]), /isn't bound to a project/);
});
