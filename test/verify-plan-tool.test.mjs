// The verify_plan MCP tool: read-only, no parameters, the same project folder as
// verify_status, and the plan for the current diff (techniques, commands, why) with
// nothing run and nothing written. Temp HOME and AD_ROOT only.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fixture, touch, tempHomeEnv, cleanup, git } from "../testkit/verify-fixtures.mjs";
import { TOOLS } from "../src/mcp/tools.mjs";
import { verifyPlan, verifyPlanText } from "../src/verify/plan.mjs";

after(cleanup);

const SERVER = fileURLToPath(new URL("../src/mcp/memory-server.mjs", import.meta.url));

function callTools(cwd, env, calls) {
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    ...calls.map(([name, args], i) => ({ jsonrpc: "2.0", id: 10 + i, method: "tools/call", params: { name, arguments: args } })),
  ];
  const r = spawnSync(process.execPath, [SERVER], { cwd, env, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8", timeout: 60_000 });
  const by = Object.fromEntries(r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.id).map((m) => [m.id, m]));
  return { by, stderr: r.stderr, text: (i) => by[10 + i]?.result?.content?.[0]?.text };
}

const serverEnv = () => {
  const { env } = tempHomeEnv();
  for (const k of ["CLAUDE_PROJECT_DIR", "AD_MEMORY_PROJECT", "AD_SESSION_ID"]) delete env[k];
  return env;
};

test("the tool: read-only, closed, no parameters, listed next to verify_status", () => {
  const plan = TOOLS.find((t) => t.name === "verify_plan");
  assert.ok(plan);
  assert.equal(plan.annotations.readOnlyHint, true);
  assert.equal(plan.annotations.destructiveHint, false);
  assert.equal(plan.annotations.openWorldHint, false);
  assert.equal(plan.inputSchema.additionalProperties, false);
  assert.deepEqual(Object.keys(plan.inputSchema.properties ?? {}), [], "no path or folder parameter");
  assert.deepEqual(plan.inputSchema.required ?? [], []);
  // verify_status takes a folder and a session since S-VX; verify_plan stays parameterless, closed and read-only.
  const status = TOOLS.find((t) => t.name === "verify_status");
  assert.equal(status.inputSchema.additionalProperties, false);
  assert.equal(status.annotations.readOnlyHint, true);
});

test("verify_plan text: the techniques, the exact commands, why, what is skipped; it says nothing was run", () => {
  const dir = fixture("monorepo");
  touch(dir, "packages/alpha/index.mjs");
  const { text, plan } = verifyPlan(dir);
  assert.match(text, /^Verify plan for .* \(budget agent, 60 s\)\. Nothing was run\./);
  assert.match(text, /Diff: 1 changed file against HEAD\./);
  assert.match(text, /- Unit tests \(packages\/alpha\): alpha: touched by the diff; .*; about \d+ s, time box \d+ s/);
  assert.match(text, /\n {4}npm test\n/);
  assert.match(text, /Skipped:\n- everything \(packages\/beta\): package not touched by the diff/);
  assert.equal(plan.techniques.length > 0, true);
  // a plan for a stack with no diff, and one with nothing to run
  assert.match(verifyPlanText(fixture("go-multi")), /Diff: none against HEAD, so the whole project\./);
  const docs = fixture("js-node-test");
  fs.appendFileSync(path.join(docs, "README.md"), "# x\n");
  assert.match(verifyPlanText(docs), /Nothing to run for a docs-only change\. This is not a pass\./);
});

test("verify_plan text: Go, Rust and Java commands for the diff, with the Windows-safe argv", () => {
  const dir = fixture("go-multi");
  touch(dir, "services/api/api.go", "// c\n");
  const t = verifyPlanText(dir);
  assert.match(t, /- Unit tests \(services\/api\): example\.com\/api: touched by the diff; Go test files found \(go test \.\/\.\.\.\)/);
  assert.match(t, /\n {4}go test -json \.\/\.\.\.\n/);
  assert.match(t, /\n {4}go vet \.\/\.\.\.\n/);
  assert.match(t, /- everything \(services\/worker\): package not touched by the diff/);
  const rust = fixture("rust-workspace");
  touch(rust, "crates/core/src/lib.rs", "// c\n");
  assert.match(verifyPlanText(rust), /\n {4}cargo test -p core-lib\n/);
});

test("over MCP: verify_plan answers for the bound project's diff, reads nothing from its arguments, and writes nothing", () => {
  const dir = fixture("go-multi");
  touch(dir, "services/api/api.go", "// c\n");
  const env = serverEnv();
  const statusBefore = git(dir, ["status", "--porcelain"]);
  const r = callTools(dir, env, [["verify_plan", {}], ["verify_plan", { path: "/etc", cwd: "/", project: "/" }], ["verify_status", {}]]);
  assert.ok(r.by[2].result.tools.some((t) => t.name === "verify_plan"), r.stderr);
  const a = r.text(0);
  assert.match(a, /Nothing was run\./, r.stderr);
  assert.match(a, new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(a, /go test -json \.\/\.\.\./);
  // the same project as verify_status
  const status = r.text(2);
  assert.match(status, new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // extra arguments (a path) move nothing
  assert.equal(r.text(1), a);
  assert.equal(git(dir, ["status", "--porcelain"]), statusBefore, "the project is untouched");
  const stateRoot = path.join(env.AD_ROOT, "verify");
  assert.ok(!fs.existsSync(stateRoot) || fs.readdirSync(stateRoot, { recursive: true }).length === 0, "verify_plan wrote no state");
});

test("over MCP: a folder that is not a project gives a plain answer, not a crash", () => {
  const env = serverEnv();
  const empty = fs.mkdtempSync(path.join(path.dirname(fixture("no-tests")), "empty-"));
  const r = callTools(empty, env, [["verify_plan", {}]]);
  assert.equal(typeof r.text(0), "string", r.stderr);
  assert.ok(r.text(0).length > 10);
});
