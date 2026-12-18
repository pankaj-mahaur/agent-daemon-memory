// Shared by test/hook-latency*.test.mjs: the budgets, the timing loop and the fixture (see test/hook-latency.test.mjs for the method).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { writeGuards } from "../src/hooks/guards.mjs";
import { open } from "../src/memory/sqlite.mjs";
import { setRunState } from "../src/verify/state.mjs";

export const OS = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
export const BUDGET_MS = {
  "tool.before": { linux: 150, macos: 200, windows: 400 },
  "session.start": { linux: 250, macos: 350, windows: 900 },
  "prompt.submit": { linux: 250, macos: 350, windows: 900 },
  // The session-end learning loop (src/wrapup): the Stop step does one small file read and answers {} when the session is no end.
  // Windows 500 (was 400): a Stop runs up to 4 git processes (the fingerprint's read-tree, add, write-tree and the handoff's
  // status), each 50-80 ms to start on Windows; after both Stop speed-ups CI measured work p50 375-521 ms against 360 allowed
  // (run 50297023941). Linux and macOS are unchanged.
  stop: { linux: 150, macos: 200, windows: 500 },
};
// `node -e 0` p50 on the machines the budgets were set for (S-PERF: Windows 188–252 ms).
const FLOOR_REF_MS = { linux: 45, macos: 60, windows: 220 };
export const STRICT = process.env.AD_HOOK_LATENCY === "strict";
export const RUNS = STRICT ? 21 : 11;

export const p50 = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function time(cmd, args, input, env) {
  const t = process.hrtime.bigint();
  const r = spawnSync(cmd, args, { input, env, encoding: "utf8", timeout: 60_000, windowsHide: true });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited ${r.status}: ${r.stderr}`);
  return ms;
}

/** Alternate the hook and the floor RUNS times; the first pair warms the file cache and is dropped. */
export function measure(hook, floor) {
  const h = [];
  const f = [];
  for (let i = 0; i <= RUNS; i++) {
    const a = time(...hook);
    const b = time(...floor);
    if (i) h.push(a), f.push(b);
  }
  return { hook: p50(h), floor: p50(f) };
}

export function fixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ad-latency-"));
  const root = path.join(home, "ad-root");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".agent-daemon", "memory"), { recursive: true });
  fs.writeFileSync(path.join(project, ".agent-daemon", "memory", "activeContext.md"), "# Active context\n\n- uses pnpm\n");
  // A git repository, as real projects are: session.start asks git for the working set.
  spawnSync("git", ["init", "-q"], { cwd: project, windowsHide: true });
  fs.writeFileSync(path.join(project, "index.js"), "export {};\n");
  // One commit, so a tree fingerprint (verify's Stop check) has a HEAD to diff against.
  const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: project, windowsHide: true });
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  // Rules the matcher has to read through: the call matches none (the common case).
  const rules = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, kind: "command", decision: "ask", reason: `rule ${i}`, rule: { type: "command", program: `tool${i}`, subcommands: ["run"], flags: null } }));
  writeGuards({ projects: { p1: { roots: [project], rules } } }, { root });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root, AD_VERIFY_RECORDER: "on" };
  // Verify: a test file and an active run for session "g" (the guard row).
  fs.writeFileSync(path.join(project, "a.test.js"), 'it("a", () => {\n  expect(1).toBe(1);\n});\n');
  setRunState(project, "g", { budget: "agent", mode: "auto" }, { env });
  // The verify Stop check's match row: a session whose transcript edited a code file (the tree now differs from HEAD by a.test.js).
  fs.writeFileSync(path.join(home, "transcript.jsonl"), JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "e1", name: "Edit", input: { file_path: path.join(project, "index.js") } }] } }) + "\n");
  for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "CLAUDE_PROJECT_DIR", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "AD_WORKER", "AD_HOOK_HOST", "AD_MEMORY_DB"]) delete env[k];
  return { home, root, project, env };
}

// L5 P3: prompt.submit also with a correction (the capture library writes to the store)
// and with a large paste (the screen and the extractor run over 60 KB).
export const PASTE = `here is the log, look at it:\n${Array.from({ length: 900 }, (_, i) => `2026-11-08T10:${String(i % 60).padStart(2, "0")}:00Z worker-${i % 7} processed batch ${i} in ${(i * 37) % 997} ms (queue ${i % 13})`).join("\n")}\nwhy is batch 512 slow?`;
export const payloads = (project) => [
  ["", "tool.before", { session_id: "s", cwd: project, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status --short" }, permission_mode: "default" }],
  ["", "prompt.submit", { session_id: "s", cwd: project, hook_event_name: "UserPromptSubmit", prompt: "can you look at why the build output is missing the css files" }],
  [" (correction)", "prompt.submit", { session_id: "s", cwd: project, hook_event_name: "UserPromptSubmit", prompt: "no, actually we use pnpm in this repo, never npm" }],
  [" (large paste)", "prompt.submit", { session_id: "s", cwd: project, hook_event_name: "UserPromptSubmit", prompt: PASTE }],
  ["", "session.start", { session_id: "s", cwd: project, hook_event_name: "SessionStart", source: "startup" }],
  // The wrap-up loop: an end phrase in the prompt (the state file is written) and a Stop that is no end.
  [" (end phrase)", "prompt.submit", { session_id: "s", cwd: project, hook_event_name: "UserPromptSubmit", prompt: "ok thanks, bye" }],
  ["", "stop", { session_id: "s", cwd: project, hook_event_name: "Stop" }],
  [" (unknown session)", "stop", { session_id: "other", cwd: project, hook_event_name: "Stop" }],
];

// Verify (P7), all in the tool.before class. Measured by test/hook-latency-verify.test.mjs so each file stays inside CI's per-file limit on a slow Windows runner.
export const verifyPayloads = (project) => [
  // Verify P7 (spikes P0e/P0f), all in the tool.before class: the plugin's PreToolUse
  // no-match hot path (no run active: node only), the guard with a run active (a clean
  // test edit: trust.mjs loads and checks), and the opt-in recorder (match and no match).
  [" (plugin PreToolUse, no run)", "tool.before", { session_id: "s", cwd: project, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(project, "index.js"), content: "export {};\n" }, permission_mode: "default" }, ["--host", "claude-code", "--plugin"]],
  [" (verify guard, run active)", "tool.before", { session_id: "g", cwd: project, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(project, "a.test.js"), old_string: "toBe(1)", new_string: "toBe(1);\n  expect(2).toBe(2)" }, permission_mode: "default" }],
  [" (recorder, no match)", "tool.after", { session_id: "s", cwd: project, hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "git status --short" }, tool_response: { stdout: "", exit_code: 0 } }, [], "tool.before"],
  // verify's Stop step (src/verify/stop.mjs), in the stop class. No match: the reply is a pure question, so no file is read
  // and git never runs. Match: code changed on a tree with no evidence, so the tree fingerprint runs (three git calls)
  // and the step blocks. (The check blocks once per tree: the timed runs after the first take the shorter once-only path, and the fingerprint, the cost that matters, runs on every one.)
  [" (verify Stop, no match)", "stop", { session_id: "s", cwd: project, hook_event_name: "Stop", last_assistant_message: "The css files are missing because the glob is wrong; should I fix the glob and rebuild?", transcript_path: path.join(path.dirname(path.dirname(project)), "transcript.jsonl") }, [], "stop"],
  [" (verify Stop, done claim)", "stop", { session_id: "v", cwd: project, hook_event_name: "Stop", last_assistant_message: "Fixed it, all tests pass. Done.", transcript_path: path.join(path.dirname(path.dirname(project)), "transcript.jsonl") }, [], "stop"],
  [" (recorder, test run)", "tool.after", { session_id: "s", cwd: project, hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "npm test" }, tool_response: { stdout: "# pass 3\n# fail 0\n# tests 3\n", exit_code: 0 } }, [], "tool.before"],
];

/**
 * The hook's own work (p50 over its floor) within its allowance.
 * @param {number} nodeFloor  `node -e 0` p50 on this runner, which scales the allowance
 */
export function check(event, { hook, floor }, nodeFloor, label) {
  const scale = Math.max(1, nodeFloor / FLOOR_REF_MS[OS]) * (STRICT ? 1 : 2);
  const allowed = (BUDGET_MS[event][OS] - FLOOR_REF_MS[OS]) * scale;
  const work = hook - floor;
  const line = `${label} ${event}: p50 ${hook.toFixed(0)} ms, floor ${floor.toFixed(0)} ms, work ${work.toFixed(0)} ms (allowed ${allowed.toFixed(0)} ms: node floor ${nodeFloor.toFixed(0)} ms, ${STRICT ? "strict" : "in-suite"})`;
  return { ok: work <= allowed, line };
}
