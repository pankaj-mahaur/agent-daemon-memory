// 12 v16.2: "the memory suites must give identical results with flows absent and present".
// Shared-file edits for flows (self-protect entries, the tool.before Workflow|Agent step, guards,
// the flows verb) are security code, so this pins that memory behaves as before the port:
//   1. an equality check: a corpus of calls that name nothing of flows (writes, removals, moves and edits of every
//      name self-protection keeps under an ad root, ordinary commands, git, and tool.before with rules present)
//      gets the same self-protection decision, class, verb class, fast-path trigger and tool.before answer as the
//      tree before the port (test/fixtures/isolation.golden.json, made from main without flows with
//      test/fixtures/isolation-corpus.mjs). Changing a protected entry, a rule or a decision fails it;
//   2. the same corpus with flows PRESENT (flows config saved, enforcement compiled, the flow plugin recorded
//      as installed) gets the same answers as with flows absent;
//   3. memory's default hook wiring has no Workflow|Agent matcher, flows present or not, until
//      `flows enforce on` writes one; the default MCP tool list lists no flow tool; the store version is
//      the same and the flows tables hold nothing until flows is used.

import "./arm-seams.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CALLS, decisions } from "./fixtures/isolation-corpus.mjs";
import { ROUTES } from "../src/hooks/routes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GOLDEN = JSON.parse(fs.readFileSync(path.join(ROOT, "test", "fixtures", "isolation.golden.json"), "utf8"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flows-iso-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));

test("the corpus decides exactly as the tree before the flows port did", async () => {
  const now = await decisions(ROOT);
  assert.deepEqual(Object.keys(now).sort(), Object.keys(GOLDEN).sort());
  const moreTriggered = [];
  for (const [key, was] of Object.entries(GOLDEN)) {
    if (typeof was === "object") {
      assert.equal(now[key].decision, was.decision, `${key}: decision`);
      assert.equal(now[key].class, was.class, `${key}: class`);
      if (was.triggered) assert.ok(now[key].triggered, `${key}: the fast path still loads self-protection`);
      else if (now[key].triggered) moreTriggered.push(Number(key.split("#")[1]));
    } else assert.equal(now[key], was, key);
  }
  // The one intended widening of the fast path: `update-ref` and `reflog` lines are examined now (flows' undo
  // points live in refs), with the same decisions as before for any ref that is not refs/flows.
  for (const i of moreTriggered) assert.match(JSON.stringify(CALLS[i]), /update-ref|reflog/, `call ${i} is newly examined only because it runs update-ref or reflog`);
});

test("with flows present (config saved, enforcement compiled, plugin recorded) the same corpus gets the same answers", async () => {
  const absent = await decisions(ROOT);
  const home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.mkdirSync(path.join(home, ".agent-daemon", "flows", "runs"), { recursive: true });
  fs.writeFileSync(path.join(home, ".agent-daemon", "flows", "config.json"), JSON.stringify({ profile: { value: "quality", saved: "2026-12-01T00:00:00Z" }, caps: { wave: 2, saved: "2026-12-01T00:00:00Z" }, enforce: { value: "on", saved: "2026-12-01T00:00:00Z" } }));
  fs.writeFileSync(path.join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "flow@agent-daemon": [{ scope: "user", installPath: path.join(home, "p"), version: "3.4.0" }] } }));
  const keep = { HOME: process.env.HOME, AD_ROOT: process.env.AD_ROOT };
  process.env.HOME = home;
  process.env.AD_ROOT = path.join(home, ".agent-daemon");
  try {
    assert.deepEqual(await decisions(ROOT), absent);
  } finally {
    for (const [k, v] of Object.entries(keep)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
});

test("memory's default wiring and surfaces carry nothing of flows until flows is used", async () => {
  // the hook routes: the Workflow|Agent step is a per-step matcher that only `flows enforce on` wires in
  const routes = ROUTES.filter((r) => r.event === "tool.before");
  for (const r of routes) assert.ok(!(r.matcher ?? []).some((m) => /Workflow|Agent/.test(m)), `${r.event}: the default matcher names neither`);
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
