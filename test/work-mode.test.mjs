// Work modes (hooks/work-mode.mjs): the phrase table, the command, the memory_mode tool,
// precedence, a new session back at auto, read-only's ask in tool.before, the context size,
// and that no mode grants a commit or a push. Temp HOME and AD_ROOT only.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as WM from "../src/hooks/work-mode.mjs";
import { PRODUCT } from "../src/product.mjs";
import { PLAN_CLEAR_CONTEXT_PREFIX } from "../src/hooks/generated-prompts.mjs";

const HOOK = fileURLToPath(new URL("../bin/hook.mjs", import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ad-mode-"));

test("detection: positives, plain English", () => {
  const cases = {
    "plan first, then we build the parser": ["plan-only"],
    "don't code yet, just plan": ["plan-only"],
    "just check why the login fails": ["read-only"],
    "just tell me what this function does": ["read-only"],
    "give me the command, I will run it": ["guided"],
    "do these fixes one by one": ["part-by-part"],
    "keep going, finish it all": ["nonstop"],
    "do it without stopping": ["nonstop"],
    "use sub agents for the three packages": ["parallel"],
    "keep working until it's done, loop mode": ["loop"],
    "ok commit each part": ["commit-each"],
    "push it": ["ship"],
    "do it part by part, commit after each": ["part-by-part", "commit-each"],
  };
  for (const [prompt, want] of Object.entries(cases)) assert.deepEqual(WM.detectModes(prompt), want, prompt);
});

test("detection: negatives, and the combining rules", () => {
  for (const p of ["what is going on here", "fix the login bug", "don't push it yet", "do not commit each file", "the parallel port driver", "this is a one-by-one-ish list", "pushing it later", ""]) {
    assert.deepEqual(WM.detectModes(p), [], p);
  }
  // read-only can't combine with a writer; guided and read-only override nonstop.
  assert.deepEqual(WM.detectModes("just check, then keep going and commit each part"), ["read-only"]);
  assert.deepEqual(WM.detectModes("guide me, keep going"), ["guided"]);
  assert.match(WM.combine(["read-only", "ship"]).note, /read-only kept/);
});

test("command: set, get, off, unknown; a user-set mode wins over a detected one", () => {
  const root = tmp();
  const s = "sess-1";
  const step = (prompt, typed = true, host = "claude") => WM.promptStep({ prompt, session: s, host, typed, root });
  let r = step(`/${PRODUCT.plugin}:mode part-by-part commit-each`);
  assert.match(r.systemMessage, /work mode part-by-part \+ commit-each/);
  assert.deepEqual(WM.readMode(s, { root }), { ...WM.readMode(s, { root }), modes: ["part-by-part", "commit-each"], source: "user" });
  r = step("just check this please");
  assert.deepEqual(WM.readMode(s, { root }).modes, ["part-by-part", "commit-each"], "user-set wins");
  r = step(`/${PRODUCT.plugin}:mode`);
  assert.match(r.systemMessage, /part-by-part/);
  r = step(`$${PRODUCT.package}-mode read-only`, true, "codex");
  assert.deepEqual(WM.readMode(s, { root }).modes, ["read-only"]);
  r = step(`/${PRODUCT.plugin}:mode bogus`);
  assert.match(r.systemMessage, /unknown work mode bogus/);
  r = step(`/${PRODUCT.plugin}:mode off`);
  assert.deepEqual(WM.readMode(s, { root }).modes, []);
  assert.match(r.systemMessage, /work mode auto/);
  // Bare /mode only when the hook was told it is ours.
  assert.equal(WM.modeCommand("/mode plan-only", "claude"), null);
  assert.equal(WM.modeCommand("/mode plan-only", "claude", { bare: true }), "plan-only");
  assert.equal(WM.modeCommand(`/${PRODUCT.plugin}:modes x`, "claude"), null);
  fs.rmSync(root, { recursive: true, force: true });
});

test("detection records for the session; generated and untyped prompts never set a mode", () => {
  const root = tmp();
  const step = (session, prompt, o = {}) => WM.promptStep({ prompt, session, host: "claude", typed: true, root, ...o });
  let r = step("a", "plan first please");
  assert.match(r.context, /Work mode: plan-only/);
  assert.match(r.context, /Say in one line/, "a change asks the agent to state the mode");
  r = step("a", "now the next thing");
  assert.doesNotMatch(r.context, /Say in one line/, "unchanged: no restatement");
  assert.equal(step("b", "plan first", { typed: false }), null, "not the user's typed words");
  assert.equal(step("c", `${PLAN_CLEAR_CONTEXT_PREFIX} plan first`, { generated: true }), null, "a generated prompt");
  assert.deepEqual(WM.readMode("b", { root }).modes, []);
  // A new session starts at auto.
  assert.equal(step("d", "fix the bug"), null);
  assert.deepEqual(WM.readMode("d", { root }).modes, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test("context: at most 2 short lines, and every line keeps the hard rule; no mode grants commit or push", () => {
  for (const m of WM.MODE_NAMES.filter((x) => x !== "auto")) {
    for (const changed of [false, true]) {
      const c = WM.contextLines([m], { changed });
      const lines = c.split("\n");
      assert.ok(lines.length <= 2, m);
      assert.ok(c.length <= 520, `${m}: ${c.length}`);
      assert.ok(c.includes(WM.HARD_RULE), m);
    }
    assert.doesNotMatch(WM.MODES[m], /\b(?:may|can|allowed to|permission to) (?:commit|push|deploy)/i, m);
  }
  assert.equal(WM.contextLines([]), null, "auto adds nothing");
  assert.match(WM.MODES["commit-each"], /never push/);
});

test("memory_mode tool: get and set for the newest session in the folder; never lifts a user's read-only", () => {
  const root = tmp();
  const cwd = path.join(root, "proj");
  assert.match(WM.modeTool({ action: "get" }, { cwd, root }), /No session recorded/);
  WM.promptStep({ prompt: "hi", session: "s1", host: "claude", typed: true, root, cwd });
  assert.match(WM.modeTool({}, { cwd, root }), /work mode auto/);
  assert.match(WM.modeTool({ action: "set", mode: "plan-only" }, { cwd, root }), /work mode plan-only/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["plan-only"]);
  assert.match(WM.modeTool({ action: "set", mode: "nope" }, { cwd, root }), /Unknown work mode/);
  WM.promptStep({ prompt: `/${PRODUCT.plugin}:mode read-only`, session: "s1", host: "claude", typed: true, root, cwd });
  assert.match(WM.modeTool({ action: "set", mode: "off" }, { cwd, root }), /stays read-only/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["read-only"]);
  // A newer session in the folder is the current one.
  WM.promptStep({ prompt: "hi", session: "s2", host: "claude", typed: true, root, cwd });
  assert.match(WM.modeTool({}, { cwd, root }), /work mode auto/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("memory_mode tool: an agent can only tighten; the user's modes stay and its own are not the user's", () => {
  const root = tmp();
  const cwd = path.join(root, "proj");
  const cmd = (prompt) => WM.promptStep({ prompt, session: "s1", host: "claude", typed: true, root, cwd });
  const tool = (mode, action = "set") => WM.modeTool({ action, mode }, { cwd, root });
  cmd("hi");
  // The user's /mode plan-only: an agent's nonstop, off or other loosening mode is refused.
  cmd(`/${PRODUCT.plugin}:mode plan-only`);
  assert.equal(WM.readMode("s1", { root }).source, "user");
  for (const m of ["nonstop", "loop", "parallel", "commit-each", "ship"]) assert.match(tool(m), /would loosen it/, m);
  assert.match(tool("off"), /stays plan-only/);
  assert.match(tool("nonstop plan-only"), /would loosen/, "a loosening name in a list refuses the whole call");
  assert.deepEqual(WM.readMode("s1", { root }), { modes: ["plan-only"], source: "user", at: WM.readMode("s1", { root }).at, corrupt: false, toolModes: [] });
  // Adding a tightening mode keeps the user's mode, and the record stays the user's.
  assert.match(tool("part-by-part"), /plan-only \+ part-by-part/);
  assert.deepEqual([WM.readMode("s1", { root }).modes, WM.readMode("s1", { root }).source], [["plan-only", "part-by-part"], "user"]);
  // ...but what the tool added is named as the tool's: not "(set by you)", and the record keeps who added it.
  assert.deepEqual(WM.readMode("s1", { root }).toolModes, ["part-by-part"]);
  const said = WM.modeTool({ action: "get" }, { cwd, root });
  assert.match(said, /\(set by you; the agent added part-by-part\)/);
  assert.doesNotMatch(WM.modeTool({ action: "set", mode: "step-through" }, { cwd, root }), /set by you\)/, "the line after an add never reads as all the user's");
  const tm = WM.readMode("s1", { root }).toolModes;
  assert.ok(tm.includes("step-through") && !tm.includes("plan-only"), `the tool's own modes are named, the user's are not (${tm})`);
  cmd(`/${PRODUCT.plugin}:mode plan-only`);
  assert.deepEqual(WM.readMode("s1", { root }).toolModes, [], "the user's own command replaces the record: nothing in it is the tool's");
  // read-only the user set is not lifted, replaced or cleared.
  cmd(`/${PRODUCT.plugin}:mode read-only`);
  assert.match(tool("plan-only"), /work mode plan-only \+ read-only/, "only adds");
  assert.match(tool("off"), /stays plan-only \+ read-only/);
  assert.match(tool("nonstop"), /would loosen/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["plan-only", "read-only"]);
  cmd(`/${PRODUCT.plugin}:mode off`);
  // A mode the tool set is the agent's: source "tool", it can set and clear its own, and the user's words and command win over it.
  assert.match(tool("nonstop"), /would loosen/, "even with no mode set, nonstop is the user's");
  assert.match(tool("guided"), /work mode guided \(set by the agent\)/);
  assert.equal(WM.readMode("s1", { root }).source, "tool");
  cmd("keep going");
  assert.deepEqual([WM.readMode("s1", { root }).modes, WM.readMode("s1", { root }).source], [["nonstop"], "detected"], "a tool-set mode doesn't block detecting the user's words");
  assert.match(tool("off"), /stays nonstop/, "a mode noticed in the user's words is theirs too");
  cmd(`/${PRODUCT.plugin}:mode off`);
  tool("read-only");
  assert.match(tool("off"), /work mode auto/, "the tool clears its own mode");
  assert.equal(WM.readMode("s1", { root }).modes.length, 0);
  // The typed path stays gated: a non-typed prompt carrying the command sets nothing.
  assert.equal(WM.promptStep({ prompt: `/${PRODUCT.plugin}:mode nonstop`, session: "s1", host: "claude", typed: false, root, cwd }), null);
  assert.equal(WM.readMode("s1", { root }).modes.length, 0);
  fs.rmSync(root, { recursive: true, force: true });
});

test("a mode record with a name this version doesn't know is corrupt for readMode, modeRecordState and read-only alike", () => {
  const root = tmp();
  const f = (s) => path.join(root, "state", "work-modes", `${createHash("sha256").update(s).digest("hex").slice(0, 32)}.json`);
  fs.mkdirSync(path.join(root, "state", "work-modes"), { recursive: true });
  fs.writeFileSync(f("s1"), JSON.stringify({ modes: ["plan-only", "future-mode"], source: "user", at: 1 }));
  fs.writeFileSync(f("s2"), JSON.stringify({ modes: ["future-mode"], source: "user", at: 1 }));
  for (const s of ["s1", "s2"]) {
    assert.equal(WM.modeRecordState(s, { root }), "corrupt", s);
    assert.equal(WM.readMode(s, { root }).corrupt, true, s);
    assert.match(WM.readOnlyReason({ session_id: s, tool_name: "Write", tool_input: { file_path: "a" } }, "", { root }) ?? "", /can't be read, so it is treated as read-only/, s);
    assert.equal(WM.readOnlyReason({ session_id: s, tool_name: "Read", tool_input: { file_path: "a" } }, "", { root }), null, `${s}: reads are not asked about`);
  }
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["plan-only"], "the known names are still shown");
  fs.writeFileSync(f("s3"), JSON.stringify({ modes: ["plan-only"], source: "user", at: 1 }));
  assert.equal(WM.modeRecordState("s3", { root }), "ok");
  assert.equal(WM.readMode("s3", { root }).corrupt, false);
  fs.rmSync(root, { recursive: true, force: true });
});

test("read-only: writes are named, reads are not", () => {
  const w = (tool_name, tool_input) => WM.isWriteCall({ tool_name, tool_input }, tool_input?.command);
  assert.ok(w("Write", { file_path: "a" }));
  assert.ok(w("Edit", { file_path: "a" }));
  for (const c of ["git commit -m x", "git -C repo push", "git add a.txt", "rm a.txt", "echo hi > a.txt", "sed -i s/a/b/ f"]) assert.ok(w("Bash", { command: c }), c);
  for (const c of ["git status", "git log --oneline", "git diff", "ls -la", "cat a.txt", "grep -rn x . 2>&1", "npm test > /dev/null"]) assert.equal(w("Bash", { command: c }), null, c);
  assert.equal(w("Read", { file_path: "a" }), null);
});

function runHook(event, payload, { home, args = [] }) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  for (const k of ["CLAUDE_PROJECT_DIR", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "AD_WORKER", "CODEX_HOME"]) delete env[k];
  const r = spawnSync(process.execPath, [HOOK, event, ...args], { input: JSON.stringify(payload), env, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : {};
}

test("spawned: a typed /mode read-only, then tool.before asks on Write, Edit and git commit and passes reads", () => {
  const home = tmp();
  const cwd = path.join(home, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  const base = { session_id: "live-1", cwd, hook_event_name: "UserPromptSubmit" };
  const out = runHook("prompt.submit", { ...base, prompt: `$${PRODUCT.package}-mode read-only` }, { home, args: ["--host", "codex"] });
  assert.match(JSON.stringify(out), /read-only/);
  const call = (tool_name, tool_input) => runHook("tool.before", { session_id: "live-1", cwd, tool_name, tool_input, permission_mode: "default", hook_event_name: "PreToolUse" }, { home });
  for (const [name, input] of [["Write", { file_path: path.join(cwd, "a.txt"), content: "x" }], ["Edit", { file_path: path.join(cwd, "a.txt"), old_string: "a", new_string: "b" }], ["Bash", { command: "git commit -m wip" }]]) {
    const d = call(name, input);
    assert.equal(d.hookSpecificOutput?.permissionDecision, "ask", `${name}: ${JSON.stringify(d)}`);
    assert.match(d.hookSpecificOutput.permissionDecisionReason, /read-only/);
  }
  for (const [name, input] of [["Read", { file_path: path.join(cwd, "a.txt") }], ["Bash", { command: "git status" }]]) {
    assert.equal(call(name, input).hookSpecificOutput?.permissionDecision, undefined, name);
  }
  // Another session in the same folder is not read-only.
  assert.equal(runHook("tool.before", { session_id: "live-2", cwd, tool_name: "Write", tool_input: { file_path: path.join(cwd, "a.txt"), content: "x" }, permission_mode: "default" }, { home }).hookSpecificOutput?.permissionDecision, undefined);
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test("spawned MCP server: memory_mode is listed, and get/set reach the session the prompt hook saw", () => {
  const home = tmp();
  const cwd = path.join(home, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  runHook("prompt.submit", { session_id: "mcp-1", cwd, prompt: "hello there" }, { home, args: ["--host", "codex"] });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  delete env.CLAUDE_PROJECT_DIR;
  delete env.CLAUDE_CODE_SESSION_ID;
  delete env.AD_SESSION_ID;
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "memory_mode", arguments: { action: "set", mode: "plan-only" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "memory_mode", arguments: {} } },
  ];
  const server = fileURLToPath(new URL("../src/mcp/memory-server.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [server], { cwd, env, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8", timeout: 30_000 });
  const by = Object.fromEntries(r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.id).map((m) => [m.id, m]));
  assert.ok(by[2].result.tools.some((t) => t.name === "memory_mode"), r.stderr);
  assert.match(by[3].result.content[0].text, /work mode plan-only/);
  assert.match(by[4].result.content[0].text, /work mode plan-only/);
  assert.deepEqual(WM.readMode("mcp-1", { root: path.join(home, ".agent-daemon") }).modes, ["plan-only"]);
  // Windows: the exited server's store file can stay locked for a moment.
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // a temp folder left behind
  }
});
