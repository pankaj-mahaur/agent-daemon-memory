// F2 "Flows that remember" (plugin-skills-workflows 05 §6): the run ledger (schema v6), the
// brakes in code on every host (Codex fixtures through `flows runs`), lessons and profile
// proposals that apply nothing without review, printed-lesson hashes, the `flows` MCP pack's
// tools/list budget.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import "./arm-seams.mjs";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-flows-f2-"));
process.env.HOME = ROOT;
process.env.USERPROFILE = ROOT;
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_WORKER"]) delete process.env[k];

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { open, SCHEMA_VERSION } = await import("../src/memory/sqlite.mjs");
const R = await import("../src/memory/flow-runs.mjs");
const CAPS = (await import("../src/memory/flow-caps.mjs")).default;
const { FLOW_TOOLS, PACK_BUDGET, callFlowTool } = await import("../src/mcp/flow-tools.mjs");
const { toolsFor, CAPTURE_MODES } = await import("../src/mcp/tools.mjs");
const { runsMain, STOP_EXIT } = await import("../src/flows/runs-cli.mjs");
const { flowsMain } = await import("../src/flows/cli.mjs");
const { buildSnapshot } = await import("../src/memory/guards-build.mjs");
const { testReviewToken } = await import("../testkit/memory-trust.mjs");

const opened = [];
after(() => {
  for (const h of opened) {
    try {
      h.close();
    } catch {}
  }
  fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

let n = 0;
async function store() {
  const dir = path.join(ROOT, `s${++n}`);
  fs.mkdirSync(path.join(dir, "flows"), { recursive: true });
  const h = await open({ dbPath: path.join(dir, "m.db") });
  opened.push(h);
  return { dir, h };
}
const ok = (line) => assert.ok(R.REPORT_PATTERNS.some((re) => re.test(line)), `off-grammar line: ${line}`);
const saveConfig = (dir, c) => fs.writeFileSync(path.join(dir, "flows", "config.json"), JSON.stringify(c));

test("a fresh store has flow_runs and flow_lessons without a schema version bump, and reopening is a no-op", async () => {
  assert.equal(SCHEMA_VERSION, 5, "memory's store version is the same with flows present");
  const { dir, h } = await store();
  assert.equal(h.get("SELECT MAX(version) AS v FROM schema_version").v, 5);
  for (const t of ["flow_runs", "flow_lessons"]) assert.ok(h.get("SELECT 1 AS x FROM sqlite_schema WHERE type = 'table' AND name = ?", [t]), t);
  h.close();
  const again = await open({ dbPath: path.join(dir, "m.db") });
  opened.push(again);
  assert.equal(again.get("SELECT COUNT(*) AS n FROM schema_version WHERE version = 6").n, 0);
  assert.equal(again.get("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name = 'flow_runs'").n, 1);
});

test("the pack's caps copy equals flows/tiers.json", () => {
  const tiers = JSON.parse(fs.readFileSync(path.join(RUNTIME, "flows", "tiers.json"), "utf8"));
  for (const [k, v] of Object.entries(tiers.presets)) assert.deepEqual(CAPS[k], { wave: v.wave, perRun: v.perRun, rounds: v.rounds, perRound: v.perRound ?? null, parts: v.parts ?? null }, k);
  assert.deepEqual(Object.keys(CAPS).sort(), Object.keys(tiers.presets).sort());
});

test("brakes: rounds and agents stop for good, a full round or a big wave refuses only that spawn, the saved wave only lowers", async () => {
  const { h } = await store();
  ok(R.startRun(h, { run_id: "run-brake1", preset: "build", host: "claude-code", saved: { caps: { wave: 2 } } }).line);
  const caps = JSON.parse(h.get("SELECT caps FROM flow_runs WHERE run_id = 'run-brake1'").caps);
  assert.equal(caps.wave, 2);
  // A saved wave above the shipped one never raises it.
  R.startRun(h, { run_id: "run-brake2", preset: "build", host: "codex", saved: { caps: { wave: 9 } } });
  assert.equal(JSON.parse(h.get("SELECT caps FROM flow_runs WHERE run_id = 'run-brake2'").caps).wave, 3);
  let s = R.stepRun(h, { run_id: "run-brake1", kind: "spawn", n: 3 });
  assert.equal(s.go, false);
  assert.equal(s.reason, "wave");
  ok(s.line);
  assert.equal(R.stepRun(h, { run_id: "run-brake1", kind: "spawn", n: 2 }).go, true, "a refused wave isn't sticky");
  for (let i = 0; i < CAPS.build.rounds; i++) assert.equal(R.stepRun(h, { run_id: "run-brake1", kind: "round" }).go, true);
  s = R.stepRun(h, { run_id: "run-brake1", kind: "round" });
  assert.deepEqual([s.go, s.reason], [false, "rounds"]);
  ok(s.line);
  // Once braked, every step stops, whatever its kind.
  assert.equal(R.stepRun(h, { run_id: "run-brake1", kind: "spawn" }).reason, "rounds");
  // The agents cap.
  R.startRun(h, { run_id: "run-agents", preset: "fix", host: "codex" });
  for (let i = 0; i < CAPS.fix.perRun; i++) assert.equal(R.stepRun(h, { run_id: "run-agents", kind: "spawn" }).go, true);
  assert.equal(R.stepRun(h, { run_id: "run-agents", kind: "spawn" }).reason, "agents");
  // Per round (project: 4): refused, then a new round lets spawns go again.
  R.startRun(h, { run_id: "run-round", preset: "project", host: "codex" });
  R.stepRun(h, { run_id: "run-round", kind: "round" });
  assert.equal(R.stepRun(h, { run_id: "run-round", kind: "spawn", n: 3 }).go, true);
  assert.equal(R.stepRun(h, { run_id: "run-round", kind: "spawn", n: 2 }).reason, "agents-per-round");
  R.stepRun(h, { run_id: "run-round", kind: "round" });
  assert.equal(R.stepRun(h, { run_id: "run-round", kind: "spawn", n: 2 }).go, true);
  // Parts: only parallel has a cap. Another preset's part is counted and goes: a part call that stopped
  // (and braked) a whole build run on Codex was the S-FB `exit 3` bug.
  const part = R.stepRun(h, { run_id: "run-round", kind: "part" });
  assert.equal(part.go, true, part.line);
  assert.match(part.line, /^flow-step: go run-round rounds=2\/\d+ spawns=\d+\/\d+ parts=1\/-$/);
  assert.equal(R.stepRun(h, { run_id: "run-round", kind: "spawn" }).go, true, "a part call doesn't brake the run");
  R.startRun(h, { run_id: "run-par1", preset: "parallel", host: "codex" });
  for (let i = 0; i < CAPS.parallel.parts; i++) assert.equal(R.stepRun(h, { run_id: "run-par1", kind: "part" }).go, true, `part ${i + 1}`);
  assert.equal(R.stepRun(h, { run_id: "run-par1", kind: "part" }).reason, "parts", "parallel's part cap still brakes");
  // Restarting a run keeps its counters; another preset can't take its id.
  assert.match(R.startRun(h, { run_id: "run-agents", preset: "fix", host: "codex" }).line, /^flow-start: exists /);
  assert.throws(() => R.startRun(h, { run_id: "run-agents", preset: "build", host: "codex" }), /run-id-taken/);
  for (const bad of [{ run_id: "x", preset: "build", host: "codex" }, { run_id: "run-bad1", preset: "nope", host: "codex" }, { run_id: "run-bad2", preset: "build", host: "cursor" }, { run_id: "run-bad3", preset: "__proto__", host: "codex" }]) {
    assert.throws(() => R.startRun(h, bad), R.RunError);
  }
});

test("brake fixtures on Codex: `flows runs` from the shell, exit 3 on stop, every line in the grammar", async () => {
  const { dir, h } = await store();
  saveConfig(dir, { profile: { value: "budget" } });
  const lines = [];
  const o = { out: (l) => lines.push(l), root: dir, cwd: dir, handle: h, journal: async () => ({ ok: true }) };
  assert.equal(await runsMain(["start", "run-codex1", "project"], o), 0);
  assert.match(lines.at(-1), /host=codex profile=budget/);
  let rounds = 0;
  while ((await runsMain(["step", "run-codex1", "round"], o)) === 0) rounds++;
  assert.equal(rounds, CAPS.project.rounds);
  assert.equal(await runsMain(["step", "run-codex1", "spawn", "1"], o), STOP_EXIT);
  assert.equal(await runsMain(["finish", "run-codex1", "stopped"], o), 0);
  assert.equal(await runsMain(["step", "run-codex1", "round"], o), STOP_EXIT, "a finished run stops");
  assert.equal(await runsMain(["list"], o), 0);
  assert.equal(await runsMain(["step", "run-codex1", "round", "--force"], o), 2);
  assert.equal(await runsMain(["start", "run-codex2", "build", "--profile", "quality"], o), 2, "no argument picks the profile");
  for (const l of lines) ok(l);
  assert.ok(lines.includes("flow-error: bad-args"));
  assert.ok(lines.some((l) => /^flow-run: run-codex1 .* outcome=stopped .* braked=rounds /.test(l)));
});

test("nothing applies without review: lessons go to the pending journal from the agent, a proposal is only recorded, printed lessons are hashed", async () => {
  const { dir, h } = await store();
  saveConfig(dir, { profile: { value: "default", saved: "2026-12-01" } });
  const before = fs.readFileSync(path.join(dir, "flows", "config.json"), "utf8");
  const journaled = [];
  R.startRun(h, { run_id: "run-retro1", preset: "iterate", host: "claude-code" });
  const out = await R.finishRun(h, { run_id: "run-retro1", outcome: "done", lessons: ["Run the tests before the review round.", "  "], propose_profile: "budget", journal: async (e) => (journaled.push(...e), { ok: true }), pkg: "ad" });
  for (const l of out.lines) ok(l);
  assert.equal(journaled.length, 1);
  assert.deepEqual([journaled[0].source_speaker, journaled[0].provisional_eligible, journaled[0].prompt_source], ["agent", false, "flows-retro"]);
  assert.match(out.lines.find((l) => l.startsWith("flow-proposal:")), /not applied/);
  assert.equal(fs.readFileSync(path.join(dir, "flows", "config.json"), "utf8"), before, "the proposal changed no setting");
  assert.equal(h.get("SELECT COUNT(*) AS n FROM learnings").n, 0, "no note was written, accepted or not");
  assert.equal(R.printedLesson(h, "run the tests before the review round"), true, "case and end punctuation don't hide a printed lesson");
  assert.equal(R.printedLesson(h, "something else"), false);
  await assert.rejects(R.finishRun(h, { run_id: "run-retro1", outcome: "done", journal: async () => ({}) }), /already-finished/);
  // A journal that fails saves no hash and finishes nothing.
  R.startRun(h, { run_id: "run-retro2", preset: "build", host: "codex" });
  await assert.rejects(R.finishRun(h, { run_id: "run-retro2", outcome: "done", lessons: ["x lesson"], journal: async () => ({ ok: false }) }), /journal/);
  assert.equal(h.get("SELECT finished_at FROM flow_runs WHERE run_id = 'run-retro2'").finished_at, null);
  await assert.rejects(R.finishRun(h, { run_id: "run-retro2", outcome: "done", lessons: ["a", "b", "c", "d"], journal: async () => ({}) }), /too-many-lessons/);
  await assert.rejects(R.finishRun(h, { run_id: "run-retro2", outcome: "done", lessons: ["x".repeat(301)], journal: async () => ({}) }), /lesson-too-long/);
  assert.deepEqual(R.runCounters(h), { runs: 2, braked: 0, lessons: 1, proposals: 1 });
});

test("a printed lesson pasted back as a remember is the agent's draft, not typed (FD28)", async () => {
  const { dir, h } = await store();
  const cap = await import("../src/memory/capture-prompt.mjs");
  const { resolveProject } = await import("../src/memory/projects.mjs");
  const { promptSource } = await import("../src/hooks/prompt-source.mjs");
  const proj = path.join(dir, "proj");
  fs.mkdirSync(proj);
  resolveProject(proj);
  R.startRun(h, { run_id: "run-paste1", preset: "build", host: "claude-code" });
  await R.finishRun(h, { run_id: "run-paste1", outcome: "done", lessons: ["Always run lint before commit."], journal: async () => ({ ok: true }) });
  const typed = (p) => promptSource({ prompt: p }, { host: "claude", env: {}, scheduled: [] });
  const pasted = await cap.capturePrompt({ prompt: "remember always run lint before commit", session_id: "s1" }, { source: typed("x"), host: "claude", cwd: proj, handle: h, remember: "Always run lint before commit." });
  const own = await cap.capturePrompt({ prompt: "remember use pnpm here", session_id: "s1" }, { source: typed("x"), host: "claude", cwd: proj, handle: h, remember: "Use pnpm here." });
  const prov = (id) => h.get("SELECT provenance, status FROM learnings WHERE id = ?", [id]);
  assert.equal(prov(pasted.id).provenance, "agent");
  assert.equal(prov(pasted.id).status, "pending");
  assert.notEqual(prov(own.id).provenance, "agent");
});

test("the flows pack: at most 5 tools within its tools/list budget, unlisted by default, every answer in the grammar", async () => {
  assert.ok(FLOW_TOOLS.length <= PACK_BUDGET.tools);
  assert.deepEqual(FLOW_TOOLS.map((t) => t.name), ["flow_start", "flow_step", "flow_finish", "flow_runs", "flow_evolve"]);
  const chars = JSON.stringify(FLOW_TOOLS).length;
  assert.ok(chars <= PACK_BUDGET.chars, `${chars} chars > ${PACK_BUDGET.chars}`);
  for (const m of CAPTURE_MODES) assert.ok(!toolsFor(m).some((t) => t.name.startsWith("flow_")), m);
  for (const t of FLOW_TOOLS) assert.equal(t.inputSchema.additionalProperties, false, t.name);
  const { dir, h } = await store();
  const o = { root: dir, cwd: null, journal: async () => ({ ok: true }) };
  for (const [name, args] of [["flow_start", { run_id: "run-pack01", preset: "critique", host: "claude-code" }], ["flow_step", { run_id: "run-pack01", kind: "round" }], ["flow_step", { run_id: "run-pack01", kind: "round" }], ["flow_finish", { run_id: "run-pack01", outcome: "stopped", propose_profile: "quality" }], ["flow_runs", {}], ["flow_step", { run_id: "nope" }], ["flow_nope", {}]]) {
    for (const l of (await callFlowTool(h, name, args, o)).split("\n")) ok(l);
  }
});

function mcp(args, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(RUNTIME, "src", "mcp", "memory-server.mjs"), ...args], { env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", () => resolve(out.split("\n").filter(Boolean).map((l) => JSON.parse(l))));
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) + "\n");
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
    p.stdin.end();
  });
}

test("the memory server lists the pack only with --packs flows", async () => {
  const env = { ...process.env, HOME: ROOT, USERPROFILE: ROOT, AD_MEMORY_DB: path.join(ROOT, "server.db") };
  const names = (msgs) => msgs.find((m) => m.id === 2)?.result?.tools?.map((t) => t.name) ?? [];
  const plain = names(await mcp([], env));
  const packed = names(await mcp(["--packs", "flows"], env));
  assert.ok(plain.length > 0 && !plain.some((n) => n.startsWith("flow_")));
  assert.deepEqual(packed.slice(plain.length), ["flow_start", "flow_step", "flow_finish", "flow_runs", "flow_evolve"]);
  assert.deepEqual(packed.slice(0, plain.length), plain);
});
