// 12 v16.2: "the memory suites must give identical results with flows absent and present": memory's default hook wiring
// names no Workflow or Agent matcher, the default MCP tool list lists no flow tool, and the store version is the same.

import "./arm-seams.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES } from "../src/hooks/routes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flows-iso-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));

test("memory's default wiring and surfaces carry nothing of flows until flows is used", async () => {
  // the hook routes: no step matches Workflow or Agent
  const routes = ROUTES.filter((r) => r.event === "tool.before");
  for (const r of routes) assert.ok(![...(r.matcher ?? []), ...Object.values(r.stepMatchers ?? {}).flat()].some((m) => /Workflow|Agent/.test(m)), `${r.event}: the default matcher names neither`);
  const t = await import("../src/memory/sqlite.mjs");
  assert.equal(t.SCHEMA_VERSION, 5, "the store version does not move with flows");
  // the default MCP server lists no flow tool (the flows pack is opt-in: --packs flows)
  const { spawnSync } = await import("node:child_process");
  const list = (extra) => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "src", "mcp", "memory-server.mjs"), ...extra], {
      input: `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "0" } } })}\n${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`,
      env: { PATH: process.env.PATH, HOME: path.join(tmp, "mcp-home"), AD_ROOT: path.join(tmp, "mcp-ad") }, encoding: "utf8", timeout: 20000,
    });
    return r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2)?.result?.tools?.map((x) => x.name) ?? [];
  };
  const base = list([]);
  assert.ok(base.length > 0 && !base.some((n) => /^flow_/.test(n)), `default tools: ${base.join(",")}`);
  assert.ok(list(["--packs", "flows"]).some((n) => /^flow_/.test(n)), "the opt-in pack lists the flow tools");
  assert.deepEqual(list(["--packs", "flows"]).filter((n) => !/^flow_/.test(n)), base, "and leaves memory's own tools as they were");
});
