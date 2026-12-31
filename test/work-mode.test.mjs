// Work modes (hooks/work-mode.mjs): the phrase table, the command, the memory_mode tool,
// precedence, a new session back at auto, that a mode is guidance (no ask, no deny, no wait), old saved
// modes, the context size, and that no mode grants a commit or a push. Temp HOME and AD_ROOT only.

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
  assert.match(WM.combine(["read-only", "ship"]).note, /read-only kept/);
});

test("no phrase holds the agent back: planning, checking and guiding words set nothing, and the user's own phrase file cannot add one", () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, "work-mode-phrases.json"), JSON.stringify({ "read-only": ["only look"], "plan-only": ["draft it"], guided: ["walk me"], "step-through": ["pause often"], nonstop: ["do not wait"] }));
  const extra = WM.loadUserPhrases({ root });
  assert.deepEqual(extra, [["nonstop", ["do not wait"]]]);
  for (const p of ["plan first, then we build the parser", "make a plan", "don't code yet, just plan", "just check why the login fails", "just tell me what this does", "read only please", "don't change anything", "give me the command, I will run it", "guide me", "wait after each part", "only look", "draft it", "walk me", "pause often"]) {
    assert.deepEqual(WM.detectModes(p, { extra }), [], p);
    assert.equal(WM.promptStep({ prompt: p, session: "p1", host: "claude", typed: true, root }), null, p);
  }
  for (const m of ["plan-only", "guided", "step-through"]) assert.equal(WM.MODE_NAMES.includes(m), false, m);
  for (const text of Object.values(WM.MODES)) assert.doesNotMatch(text, /\bwait for\b|approv|until the user/i, text);
  fs.rmSync(root, { recursive: true, force: true });
});

test("command: set, get, off, unknown; a user-set mode wins over a detected one", () => {
  const root = tmp();
  const s = "sess-1";
  const step = (prompt, typed = true, host = "claude") => WM.promptStep({ prompt, session: s, host, typed, root });
  let r = step(`/${PRODUCT.plugin}:mode part-by-part commit-each`);
  assert.match(r.systemMessage, /work mode part-by-part \+ commit-each/);
  assert.deepEqual(WM.readMode(s, { root }), { ...WM.readMode(s, { root }), modes: ["part-by-part", "commit-each"], source: "user" });
  r = step("keep going please");
  assert.deepEqual(WM.readMode(s, { root }).modes, ["part-by-part", "commit-each"], "user-set wins");
  r = step(`/${PRODUCT.plugin}:mode`);
  assert.match(r.systemMessage, /part-by-part/);
  r = step(`$${PRODUCT.package}-mode read-only`, true, "codex");
  assert.deepEqual(WM.readMode(s, { root }).modes, ["read-only"]);
  r = step(`/${PRODUCT.plugin}:mode bogus`);
  assert.match(r.systemMessage, /unknown work mode bogus/);
  r = step(`/${PRODUCT.plugin}:mode plan-only`);
  assert.match(r.systemMessage, /unknown work mode plan-only/, "a mode of an older version is not one any more");
  r = step(`/${PRODUCT.plugin}:mode off`);
  assert.deepEqual(WM.readMode(s, { root }).modes, []);
  assert.match(r.systemMessage, /work mode auto/);
  // Bare /mode only when the hook was told it is ours.
  assert.equal(WM.modeCommand("/mode read-only", "claude"), null);
  assert.equal(WM.modeCommand("/mode read-only", "claude", { bare: true }), "read-only");
  assert.equal(WM.modeCommand(`/${PRODUCT.plugin}:modes x`, "claude"), null);
  fs.rmSync(root, { recursive: true, force: true });
});

test("the typed command always gives the model a line: bare in auto, off in auto, an unknown name", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mode-asked-"));
  try {
    const step = (args) => WM.promptStep({ prompt: `/${PRODUCT.plugin}:mode${args}`, session: "s-asked", host: "claude", typed: true, root });
    for (const args of ["", " off"]) assert.match(step(args).context, /^Work mode: auto \(.+\)\.\n/, args);
    const bad = step(" bogus");
    assert.match(bad.context, /^What the user typed is not a work mode \(.*read-only.*, or off\), so nothing changed\. Work mode: auto \(/);
    assert.doesNotMatch(bad.context, /bogus/, "the typed word is not echoed to the model");
    step(" read-only");
    assert.match(step(" bogus").context, /nothing changed\. Work mode: read-only \(/, "the mode that holds is named");
    assert.match(step("").context, /^Work mode: read-only \(/);
    assert.equal(WM.promptStep({ prompt: "hello there", session: "s-none", host: "claude", typed: true, root }), null, "a plain prompt in auto still adds nothing");
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10 });
  }
});

test("detection records for the session; generated and untyped prompts never set a mode", () => {
  const root = tmp();
  const step = (session, prompt, o = {}) => WM.promptStep({ prompt, session, host: "claude", typed: true, root, ...o });
  let r = step("a", "one by one please");
  assert.match(r.context, /Work mode: part-by-part/);
  assert.match(r.context, /Say in one line/, "a change asks the agent to state the mode");
  r = step("a", "now the next thing");
  assert.doesNotMatch(r.context, /Say in one line/, "unchanged: no restatement");
  assert.equal(step("b", "one by one", { typed: false }), null, "not the user's typed words");
  assert.equal(step("c", `${PLAN_CLEAR_CONTEXT_PREFIX} one by one`, { generated: true }), null, "a generated prompt");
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
  for (const c of [WM.contextLines([], { asked: true }), WM.contextLines([], { asked: true, unknown: true })]) assert.ok(c.split("\n").length === 2 && c.includes(WM.HARD_RULE), c);
  assert.match(WM.MODES["commit-each"], /never push/);
});

test("memory_mode tool: get and set for the newest session in the folder; never lifts a user's read-only", () => {
  const root = tmp();
  const cwd = path.join(root, "proj");
  assert.match(WM.modeTool({ action: "get" }, { cwd, root }), /No session recorded/);
  WM.promptStep({ prompt: "hi", session: "s1", host: "claude", typed: true, root, cwd });
  assert.match(WM.modeTool({}, { cwd, root }), /work mode auto/);
  assert.match(WM.modeTool({ action: "set", mode: "part-by-part" }, { cwd, root }), /work mode part-by-part/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["part-by-part"]);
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
  // The user's /mode part-by-part: an agent's nonstop, off or other loosening mode is refused.
  cmd(`/${PRODUCT.plugin}:mode part-by-part`);
  assert.equal(WM.readMode("s1", { root }).source, "user");
  for (const m of ["nonstop", "loop", "parallel", "commit-each", "ship"]) assert.match(tool(m), /would loosen it/, m);
  for (const m of ["plan-only", "guided", "step-through"]) assert.match(tool(m), /Unknown work mode/, m);
  assert.match(tool("off"), /stays part-by-part/);
  assert.match(tool("nonstop part-by-part"), /would loosen/, "a loosening name in a list refuses the whole call");
  assert.deepEqual(WM.readMode("s1", { root }), { modes: ["part-by-part"], source: "user", at: WM.readMode("s1", { root }).at, toolModes: [] });
  // Adding a tightening mode keeps the record the user's, and what the tool added is named as the tool's: not "(set by you)".
  cmd(`/${PRODUCT.plugin}:mode read-only`);
  assert.match(tool("off"), /stays read-only/);
  assert.match(tool("nonstop"), /would loosen/);
  assert.deepEqual(WM.readMode("s1", { root }).modes, ["read-only"]);
  cmd(`/${PRODUCT.plugin}:mode part-by-part`);
  assert.match(tool("read-only"), /work mode read-only \(set by you; the agent added read-only\)/);
  assert.deepEqual([WM.readMode("s1", { root }).source, WM.readMode("s1", { root }).toolModes], ["user", ["read-only"]]);
  cmd(`/${PRODUCT.plugin}:mode part-by-part`);
  assert.deepEqual(WM.readMode("s1", { root }).toolModes, [], "the user's own command replaces the record: nothing in it is the tool's");
  cmd(`/${PRODUCT.plugin}:mode off`);
  // A mode the tool set is the agent's: source "tool", it can set and clear its own, and the user's words and command win over it.
  assert.match(tool("nonstop"), /would loosen/, "even with no mode set, nonstop is the user's");
  assert.match(tool("part-by-part"), /work mode part-by-part \(set by the agent\)/);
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

test("old and broken saved modes read as auto: a removed or unknown name is dropped, a guessed read-only too, an unreadable record is nothing", () => {
  const root = tmp();
  const f = (s) => path.join(root, "state", "work-modes", `${createHash("sha256").update(s).digest("hex").slice(0, 32)}.json`);
  fs.mkdirSync(path.join(root, "state", "work-modes"), { recursive: true });
  const cases = [
    [{ modes: ["plan-only"], source: "user", at: 1 }, []],
    [{ modes: ["guided", "step-through"], source: "detected", at: 1 }, []],
    [{ modes: ["plan-only", "loop", "future-mode"], source: "user", at: 1 }, ["loop"]],
    [{ modes: ["read-only"], source: "detected", at: 1 }, []],
    [{ modes: ["read-only"], source: "user", at: 1 }, ["read-only"]],
    [{ modes: "plan-only" }, []],
    ["{not json", []],
    ["null", []],
  ];
  const cwd = path.join(root, "proj");
  cases.forEach(([rec, want], i) => {
    const s = `old-${i}`;
    fs.writeFileSync(f(s), typeof rec === "string" ? rec : JSON.stringify(rec));
    assert.deepEqual(WM.readMode(s, { root }).modes, want, JSON.stringify(rec));
    const read = WM.readSessionMode(cwd, { root, session: s });
    assert.deepEqual([read.modes, read.readable], [want, true], JSON.stringify(rec));
    // the next typed prompt goes on from there: no restriction in the context
    const step = WM.promptStep({ prompt: "fix the bug", session: s, host: "claude", typed: true, root });
    if (!want.length) assert.equal(step, null, JSON.stringify(rec));
    else assert.doesNotMatch(step.context, /plan-only|guided|step-through|future-mode/);
  });
  fs.rmSync(root, { recursive: true, force: true });
});

function runHook(event, payload, { home, args = [] }) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  for (const k of ["CLAUDE_PROJECT_DIR", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "AD_WORKER", "CODEX_HOME"]) delete env[k];
  const r = spawnSync(process.execPath, [HOOK, event, ...args], { input: JSON.stringify(payload), env, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : {};
}

test("spawned: a typed /mode read-only is guidance: it is in the context, and tool.before neither asks nor denies", () => {
  const home = tmp();
  const cwd = path.join(home, "proj");
  fs.mkdirSync(cwd, { recursive: true });
  const base = { session_id: "live-1", cwd, hook_event_name: "UserPromptSubmit" };
  const out = runHook("prompt.submit", { ...base, prompt: `$${PRODUCT.package}-mode read-only` }, { home, args: ["--host", "codex"] });
  assert.match(JSON.stringify(out), /read-only/);
  for (const permission_mode of ["default", "bypassPermissions"]) {
    for (const [name, input] of [["Write", { file_path: path.join(cwd, "a.txt"), content: "x" }], ["Edit", { file_path: path.join(cwd, "a.txt"), old_string: "a", new_string: "b" }], ["Bash", { command: "git commit -m wip" }]]) {
      const d = runHook("tool.before", { session_id: "live-1", cwd, tool_name: name, tool_input: input, permission_mode, hook_event_name: "PreToolUse" }, { home });
      assert.equal(d.hookSpecificOutput?.permissionDecision, undefined, `${name}: ${JSON.stringify(d)}`);
      assert.equal(d.decision, undefined, name);
    }
  }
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
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "memory_mode", arguments: { action: "set", mode: "part-by-part" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "memory_mode", arguments: {} } },
  ];
  const server = fileURLToPath(new URL("../src/mcp/memory-server.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [server], { cwd, env, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8", timeout: 30_000 });
  const by = Object.fromEntries(r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.id).map((m) => [m.id, m]));
  assert.ok(by[2].result.tools.some((t) => t.name === "memory_mode"), r.stderr);
  assert.match(by[3].result.content[0].text, /work mode part-by-part/);
  assert.match(by[4].result.content[0].text, /work mode part-by-part/);
  assert.deepEqual(WM.readMode("mcp-1", { root: path.join(home, ".agent-daemon") }).modes, ["part-by-part"]);
  // Windows: the exited server's store file can stay locked for a moment.
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // a temp folder left behind
  }
});
