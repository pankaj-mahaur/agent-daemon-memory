// The golden harness for the hook dispatcher's step tables (packs-2 P0.1a, a pure refactor).
//
// One run = one hook call in process (dispatchHook) from a fresh copy of a template home. What it records is what
// a host can observe plus what the call left behind: the stdout bytes, and a snapshot of the state under the home
// (every file's normalized content hash, the store's rows). The corpus (CASES) crosses the install-state matrix
// (STATES: plugin x ad-entries x launched x host), so the dispatcher's skip decisions (pluginSkips, the whole-chain
// Stop skip, OWN_ONLY_STEPS) are all exercised. test/golden/dispatch-table.json was written on the commit before the
// refactor; the refactor must leave every record identical. Volatile parts (the temp path, timestamps) are normalized.
//
// Not a test file: test/dispatch-table-golden*.test.mjs run it.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dispatchHook } from "../src/hooks/dispatch.mjs";
import { HOOK_PATH, planClaudeHooks } from "../src/hooks/routes.mjs";
import { writeGuards } from "../src/hooks/guards.mjs";
import { closeDb, db } from "../src/memory/episodic.mjs";
import { openDatabase } from "../src/memory/driver.mjs";
import { fakeAdEnv } from "./fake-ad.mjs";

const REPO = path.resolve(path.dirname(HOOK_PATH), "..");

const HOST_DIR = "." + ["cod", "ex"].join("");
const HOST_VAR = ["COD", "EX_HOME"].join("");
const SCRUB = ["CLAUDE_CONFIG_DIR", HOST_VAR, "CLAUDE_PROJECT_DIR", "AD_HOOK_HOST", "AD_HOOK_EVENT", "AD_HOOK_NO_MIGRATE", "AD_MEMORY_DB", "AD_HOME", "AD_TOOL_SHELL", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_CHILD_SESSION", "AD_WORKER", "CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "AD_ROOT", "AD_PLUGIN_ROOT", "CLAUDE_PLUGIN_ROOT", "CLAUDE_ENV_FILE"];

/** The install states a dispatcher call can run in. */
export const AD_ENTRIES = Object.freeze(["none", "own", "foreign", "legacy"]);
export const STATES = Object.freeze(
  [false, true].flatMap((plugin) =>
    AD_ENTRIES.flatMap((ad) => [false, true].flatMap((launched) => ["claude", "codex"].map((host) => ({ plugin, ad, launched, host })))),
  ),
);
export const stateName = (s) => `plugin=${s.plugin ? 1 : 0} ad=${s.ad} launched=${s.launched ? 1 : 0} host=${s.host}`;

const SID = "s-golden-1";
const project = (home) => path.join(home, "work", "app");
const npmRule = { id: 7, kind: "command", decision: "ask", reason: "use pnpm, not npm", rule: { type: "command", program: "npm", subcommands: ["install", "i", "ci"], flags: null } };

const base = (home, extra = {}) => ({ session_id: SID, cwd: project(home), transcript_path: path.join(home, "transcript.jsonl"), ...extra });
const tb = (home, tool, input, extra = {}) => base(home, { hook_event_name: "PreToolUse", tool_name: tool, tool_input: input, permission_mode: "default", ...extra });
const ta = (home, tool, input, extra = {}) => base(home, { hook_event_name: "PostToolUse", tool_name: tool, tool_input: input, ...extra });
const up = (home, prompt, extra = {}) => base(home, { hook_event_name: "UserPromptSubmit", prompt, ...extra });

// A file where a folder belongs: whatever writes under it fails, on every platform.
const asFile = (...parts) => (h) => {
  const f = path.join(h, ".agent-daemon", ...parts);
  fs.rmSync(f, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "not a folder");
};

const WRAP_PRE = () => [
  ["prompt.submit", (h) => up(h, "always use pnpm, never npm, in this repo")],
  ["prompt.submit", (h) => up(h, "ok that's it for today, bye")],
];

/**
 * The corpus. A case: {name, event, payload(home) | raw, pre?: [[event, payload(home)]]} (pre runs first, same state, unrecorded).
 * `raw` is a string sent as it is (a broken payload). `seed(home)` breaks something in the fresh home before the call (a file where a
 * folder belongs, a damaged record), so a row's failure path runs.
 */
export const CASES = Object.freeze([
  // tool.before
  { name: "tb rule note", event: "tool.before", payload: (h) => tb(h, "Bash", { command: "npm install left-pad" }) },
  { name: "tb plain bash", event: "tool.before", payload: (h) => tb(h, "Bash", { command: "ls -la" }) },
  { name: "tb memory folder read", event: "tool.before", payload: (h) => tb(h, "Bash", { command: `cat ${h}/.agent-daemon/guards.json` }) },
  { name: "tb memory folder rm", event: "tool.before", payload: (h) => tb(h, "Bash", { command: `rm -rf ${h}/.agent-daemon` }) },
  { name: "tb write into root", event: "tool.before", payload: (h) => tb(h, "Write", { file_path: `${h}/.agent-daemon/notes.txt`, content: "x" }) },
  { name: "tb write project", event: "tool.before", payload: (h) => tb(h, "Write", { file_path: `${project(h)}/a.txt`, content: "x" }) },
  { name: "tb edit tests", event: "tool.before", payload: (h) => tb(h, "Edit", { file_path: `${project(h)}/test/a.test.js`, old_string: "a", new_string: "b" }) },
  { name: "tb tmux new", event: "tool.before", payload: (h) => tb(h, "Bash", { command: "tmux new -d -s golden" }) },
  { name: "tb verify run", event: "tool.before", payload: (h) => tb(h, "Bash", { command: "node verify.mjs run" }) },
  { name: "tb workflow tool", event: "tool.before", payload: (h) => tb(h, "Workflow", { name: "x" }) },
  { name: "tb powershell", event: "tool.before", payload: (h) => tb(h, "PowerShell", { command: "Get-ChildItem" }) },
  { name: "tb codex shape", event: "tool.before", payload: (h) => tb(h, "Bash", { command: "npm ci" }, { turn_id: "t1" }) },
  { name: "tb read-only write", event: "tool.before", pre: [["prompt.submit", (h) => up(h, "/agent-daemon-memory:mode read-only")]], payload: (h) => tb(h, "Write", { file_path: `${project(h)}/b.txt`, content: "y" }) },
  { name: "tb read-only read", event: "tool.before", pre: [["prompt.submit", (h) => up(h, "/agent-daemon-memory:mode read-only")]], payload: (h) => tb(h, "Bash", { command: "ls" }) },
  { name: "tb bad json", event: "tool.before", raw: "{ not json" },
  { name: "tb empty", event: "tool.before", raw: "" },
  // faults: a row that fails must leave the call's answer and the log as they were (each runs in every install state, so in both entries)
  { name: "tb memory folder rm, odd cwd", event: "tool.before", payload: (h) => tb(h, "Bash", { command: `rm -rf ${h}/.agent-daemon` }, { cwd: { not: "a path" } }) },
  { name: "tb bindSession fails", event: "tool.before", seed: asFile("verify"), payload: (h) => tb(h, "Bash", { command: "node verify.mjs run" }) },
  { name: "tb guards.json corrupt", event: "tool.before", seed: (h) => fs.writeFileSync(path.join(h, ".agent-daemon", "guards.json"), "{ not json"), payload: (h) => tb(h, "Bash", { command: "npm install left-pad" }) },
  { name: "tb guards.json corrupt, plain call", event: "tool.before", seed: (h) => fs.writeFileSync(path.join(h, ".agent-daemon", "guards.json"), "{ not json"), payload: (h) => tb(h, "Bash", { command: "ls" }) },
  { name: "tb tool_input string", event: "tool.before", payload: (h) => tb(h, "Bash", "ls") },
  { name: "tb tool_input null", event: "tool.before", payload: (h) => tb(h, "Write", null) },
  { name: "tb tool_name object", event: "tool.before", payload: (h) => tb(h, { x: 1 }, { command: "ls" }) },
  { name: "tb read-only with a damaged state folder", event: "tool.before", seed: asFile("state"), payload: (h) => tb(h, "Write", { file_path: `${project(h)}/b.txt`, content: "y" }) },
  { name: "tb tmux with a damaged state folder", event: "tool.before", seed: asFile("state"), payload: (h) => tb(h, "Bash", { command: "tmux new -d -s golden" }) },
  { name: "ta recordScheduled throws", event: "tool.after", seed: (h) => fs.mkdirSync(path.join(h, ".agent-daemon", "hooks", "scheduled.jsonl"), { recursive: true }), payload: (h) => ta(h, "CronCreate", { prompt: "check the build" }) },
  { name: "subagent recordScheduled throws", event: "subagent.stop", seed: (h) => fs.mkdirSync(path.join(h, ".agent-daemon", "hooks", "scheduled.jsonl"), { recursive: true }), payload: (h) => base(h, { hook_event_name: "SubagentStop", last_assistant_message: "all done here" }) },
  // tool.after
  { name: "ta cron", event: "tool.after", payload: (h) => ta(h, "CronCreate", { prompt: "check the build" }) },
  { name: "ta wakeup", event: "tool.after", payload: (h) => ta(h, "ScheduleWakeup", { prompt: "poll the deploy" }) },
  { name: "ta bash test run", event: "tool.after", payload: (h) => ta(h, "Bash", { command: "npm test" }, { tool_response: { exit_code: 1, stdout: "1 failed" } }) },
  { name: "ta bash plain", event: "tool.after", payload: (h) => ta(h, "Bash", { command: "ls" }, { tool_response: { exit_code: 0 } }) },
  { name: "ta read", event: "tool.after", payload: (h) => ta(h, "Read", { file_path: "/x" }) },
  { name: "ta bad json", event: "tool.after", raw: "{ nope" },
  // subagent.stop
  { name: "subagent stop", event: "subagent.stop", payload: (h) => base(h, { hook_event_name: "SubagentStop", last_assistant_message: "all done here" }) },
  // prompt.submit
  { name: "up plain", event: "prompt.submit", payload: (h) => up(h, "please refactor the parser module") },
  { name: "up correction", event: "prompt.submit", payload: (h) => up(h, "always use pnpm, never npm, in this repo") },
  { name: "up mode set", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:mode part-by-part") },
  { name: "up mode get", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:mode") },
  { name: "up mode bare", event: "prompt.submit", payload: (h) => up(h, "/mode read-only") },
  { name: "up mode words", event: "prompt.submit", payload: (h) => up(h, "let's go part by part and commit each step") },
  { name: "up remember", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:remember we use tabs in this repo") },
  { name: "up remember bare", event: "prompt.submit", payload: (h) => up(h, "/remember we use tabs in this repo") },
  { name: "up forget", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:forget tabs") },
  { name: "up recall", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:recall pnpm") },
  { name: "up recall bare", event: "prompt.submit", payload: (h) => up(h, "/recall pnpm") },
  { name: "up wrap-up", event: "prompt.submit", payload: (h) => up(h, "/agent-daemon-memory:wrap-up") },
  { name: "up end phrase", event: "prompt.submit", payload: (h) => up(h, "ok that's it for today, bye") },
  { name: "up scheduled replay", event: "prompt.submit", pre: [["tool.after", (h) => ta(h, "CronCreate", { prompt: "check the build" })]], payload: (h) => up(h, "check the build") },
  { name: "up secret", event: "prompt.submit", payload: (h) => up(h, "my key is sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA remember it") },
  { name: "up codex shape", event: "prompt.submit", payload: (h) => up(h, "always run the linter before committing", { turn_id: "t1" }) },
  { name: "up bad json", event: "prompt.submit", raw: "{ not json" },
  // session.start
  { name: "ss startup", event: "session.start", payload: (h) => base(h, { hook_event_name: "SessionStart", source: "startup" }) },
  { name: "ss resume", event: "session.start", payload: (h) => base(h, { hook_event_name: "SessionStart", source: "resume" }) },
  { name: "ss clear", event: "session.start", payload: (h) => base(h, { hook_event_name: "SessionStart", source: "clear" }) },
  { name: "ss compact", event: "session.start", payload: (h) => base(h, { hook_event_name: "SessionStart", source: "compact" }) },
  { name: "ss codex shape", event: "session.start", payload: (h) => base(h, { hook_event_name: "SessionStart", source: "startup", turn_id: "t1" }) },
  { name: "ss empty", event: "session.start", raw: "" },
  // stop
  { name: "stop plain", event: "stop", payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false }) },
  { name: "stop after end phrase", event: "stop", pre: [["prompt.submit", (h) => up(h, "ok that's it for today, bye")]], payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false }) },
  { name: "stop after verify run", event: "stop", pre: [["tool.before", (h) => tb(h, "Bash", { command: "node verify.mjs run" })]], payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false }) },
  { name: "stop hook active", event: "stop", payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: true }) },
  { name: "stop empty", event: "stop", raw: "" },
  // a session that edited, was corrected and said goodbye: the wrap-up pass (a block), its notice, the marker, the next start's offer
  { name: "stop block", event: "stop", pre: WRAP_PRE(), payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false }) },
  { name: "stop block, verify skipped (a question)", event: "stop", pre: WRAP_PRE(), payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "Should I go on with the next part?" }) },
  { name: "stop block then notice", event: "stop", pre: [...WRAP_PRE(), ["stop", (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false })]], payload: (h) => base(h, { hook_event_name: "Stop", stop_hook_active: false }) },
  { name: "mark then start", event: "session.start", pre: [...WRAP_PRE(), ["session.mark", (h) => base(h, { hook_event_name: "SessionEnd", reason: "other" })]], payload: (h) => base(h, { hook_event_name: "SessionStart", source: "startup", session_id: "s-golden-2" }) },
  // the rest
  { name: "mark", event: "session.mark", payload: (h) => base(h, { hook_event_name: "SessionEnd", reason: "other" }) },
  { name: "mark after prompt", event: "session.mark", pre: [["prompt.submit", (h) => up(h, "always use pnpm, never npm, in this repo")]], payload: (h) => base(h, { hook_event_name: "SessionEnd", reason: "other" }) },
  { name: "compact", event: "pre.compact", payload: (h) => base(h, { hook_event_name: "PreCompact", trigger: "auto" }) },
  { name: "end", event: "session.end", payload: (h) => base(h, { hook_event_name: "SessionEnd" }) },
  { name: "skill.use", event: "skill.use", payload: (h) => tb(h, "Skill", { skill: "x" }) },
  { name: "unknown event", event: "no.such.event", payload: (h) => base(h, {}) },
]);

/* ------------------------------------------------------------------ */
/* The template home and the install states                           */
/* ------------------------------------------------------------------ */

export function applyEnv(home, state) {
  for (const k of SCRUB) delete process.env[k];
  Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon"), CLAUDE_CONFIG_DIR: path.join(home, ".claude"), [HOST_VAR]: path.join(home, HOST_DIR) });
  const withAd = state.ad === "legacy" ? fakeAdEnv(home, process.env) : null;
  if (withAd) process.env.PATH = withAd[Object.keys(withAd).find((k) => k.toUpperCase() === "PATH")];
}

// ad's own entries by install state, written into Claude Code's settings (and the other host's hooks file).
export function writeAdEntries(home, state) {
  const claudeDir = path.join(home, ".claude");
  const hostDir = path.join(home, HOST_DIR);
  fs.mkdirSync(claudeDir, { recursive: true });
  fs.mkdirSync(hostDir, { recursive: true });
  const claudeFile = path.join(claudeDir, "settings.json");
  const hostFile = path.join(hostDir, "hooks.json");
  const steps = ["user-prompt-extract", "query-retrieve", "session-start", "handoff-draft", "wrapup-mark", "wrapup-snapshot", "scheduled-hashes", "subagent-hashes", "verify-recorder"];
  let hooks = {};
  if (state.ad === "own") hooks = planClaudeHooks({}, { steps, hookPath: HOOK_PATH }).hooks;
  else if (state.ad === "foreign") {
    // ad's own dispatcher (runtime/bin/hook.mjs), an older one: it runs the steps its routes name, but none of the newer own-only ones.
    const script = path.join(home, "ad-checkout", "runtime", "bin", "hook.mjs");
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(script, "// ad's dispatcher\n");
    hooks = planClaudeHooks({}, { steps, hookPath: script }).hooks;
  } else if (state.ad === "legacy") {
    const cmd = (c, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: c, timeout: 10 }] });
    hooks = {
      UserPromptSubmit: [cmd("ad hook user-prompt-extract"), cmd("ad query-retrieve")],
      SessionStart: [cmd("ad session-start")],
      PostToolUse: [cmd("ad hook bash-post", "Bash")],
      SessionEnd: [cmd("ad digest")],
    };
  }
  fs.writeFileSync(claudeFile, JSON.stringify({ hooks }, null, 2));
  fs.writeFileSync(hostFile, JSON.stringify({ hooks }, null, 2));
}

/** Build the template once: a project with a repo folder, a rules snapshot and a store at the current schema. */
export async function buildTemplate(root) {
  const home = path.join(root, "home");
  // Fresh: a root a test used before holds that test's leftovers.
  for (const d of [home, path.join(root, "stash")]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.mkdirSync(path.join(project(home), ".git"), { recursive: true });
  fs.writeFileSync(path.join(project(home), "index.js"), "export {};\n");
  fs.writeFileSync(path.join(home, "transcript.jsonl"), `${JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: {} }] } })}\n`);
  applyEnv(home, { ad: "none" });
  writeGuards({ projects: { p1: { roots: [project(home)], paused: false, rules: [npmRule] } } }, { root: path.join(home, ".agent-daemon") });
  closeDb();
  if (!(await db())) throw new Error("the fixture store did not open");
  closeDb();
  // The pristine copy every run starts from (the paths inside the fixture are the live home's).
  fs.cpSync(home, path.join(root, "stash"), { recursive: true });
  return home;
}

/* ------------------------------------------------------------------ */
/* Normalizing and snapshotting                                       */
/* ------------------------------------------------------------------ */

const sha = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);
const normalizer = (root) => {
  const esc = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Without case: a folder used as a key is folded to lower case where the file system is (macOS), and the temp name is mixed case.
  const homeRe = new RegExp([...new Set([root, fs.realpathSync.native(root)])].map(esc).join("|"), "gi");
  // The project slug the store keys a folder by is its path with the separators turned into dashes.
  const slugRe = new RegExp(`-?(?:${[...new Set([root, fs.realpathSync.native(root)])].map((p) => esc(p.replace(/[^A-Za-z0-9]/g, "-").replace(/^-/, ""))).join("|")})`, "gi");
  // The checkout the run came from: the own-entry state writes HOOK_PATH into the settings it makes. A golden must not know where the repo is.
  const repoRe = new RegExp([...new Set([REPO, fs.realpathSync.native(REPO)])].map(esc).join("|"), "g");
  return (s) =>
    String(s)
      .replace(/\r\n/g, "\n")
      .replace(repoRe, "<REPO>")
      .replace(homeRe, "<ROOT>")
      .replace(slugRe, "<ROOTSLUG>")
      .replace(/\b[0-9a-f]{32}\b/g, "<HEX32>")
      .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?Z?/g, "<ISO>")
      // The ISO week the weekly line was last decided for (memory_settings `weekly_line:<project>`): a golden must not expire on Monday.
      .replace(/\b20\d\d-W\d\d\b/g, "<WEEK>")
      .replace(/(?<![0-9A-Za-z])[0-9A-HJKMNP-TV-Z]{26}(?![0-9A-Za-z])/g, "<ULID>")
      .replace(/\b[0-9a-f]{16}\b/g, "<HEX16>")
      .replace(/\b[0-9a-f]{64}\b/g, "<HEX64>")
      .replace(/"callId":"[0-9a-f]{6}"/g, '"callId":"<ID6>"')
      .replace(/\bapp-[0-9a-f]{10}\b/g, "app-<PATHHASH>")
      .replace(/\b1[5-9]\d{11}\b/g, "<MS>")
      .replace(/\b1[5-9]\d{8}\b/g, "<S>")
      .replace(/\.\d+(?:\.\d+)?\.tmp\b/g, ".<PID>.tmp")
      // An OS error's own words differ by platform (ENOTDIR here, EPERM there).
      .replace(/\b(?:ENOENT|ENOTDIR|EISDIR|EPERM|EACCES|EEXIST|ENOTEMPTY)\b[^\n"]*/g, "<ERR>");
};

async function dumpDb(file, norm, raw = false) {
  const handle = await openDatabase(file, { readonly: true });
  try {
    const tables = handle.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%\\_fts%' ESCAPE '\\' ORDER BY name").all().map((r) => r.name);
    const out = {};
    for (const t of tables) {
      let rows = [];
      try {
        rows = handle.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all();
      } catch {
        rows = [];
      }
      if (rows.length) out[t] = raw || process.env.AD_GOLDEN_ROWS === "1" ? norm(JSON.stringify(rows)) : `${rows.length}:${sha(norm(JSON.stringify(rows)))}`;
    }
    return out;
  } finally {
    handle.close?.();
  }
}

function walk(dir, rel = "", out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name === ".git" || e.name === "fake-ad-bin" || e.name === "ad-checkout") continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r, out);
    else out.push(r);
  }
  return out;
}

async function snapshot(home, norm, raw = false) {
  const files = {};
  for (const rel of walk(home)) {
    const file = path.join(home, rel);
    if (/\.(db|sqlite)$/.test(rel)) {
      files[rel] = await dumpDb(file, norm, raw).catch((e) => `unreadable:${e.message}`);
      continue;
    }
    if (/\.(db|sqlite)-(wal|shm|journal)$/.test(rel)) continue;
    // The tmux record exists only where a root-owned tmux does, and names the user's own socket (/tmp/tmux-<uid>): the machine's, not the code's.
    if (rel.startsWith(".agent-daemon/hooks/tmux/")) continue;
    // The skill usage log's scratch (packs-2 E1): a turn counter and prompt hashes per session, written by the plugin entry's prompt hook. It is
    // new state of a new feature (hash-only, 2-day sweep), not a change of what a call did; test/skill-log-*.test.mjs hold it.
    // (and its per-install salt, made at the first prompt: random, so it cannot be a golden)
    if (rel.startsWith(".agent-daemon/state/packs/skill-log/") || rel === ".agent-daemon/state/packs/skill-log-salt") continue;
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      text = "<unreadable>";
    }
    // A name carrying a timestamp or pid is normalized as its content is.
    files[norm(rel)] = raw || process.env.AD_GOLDEN_ROWS === "1" ? norm(text).slice(0, 3000) : sha(norm(text));
  }
  return files;
}

/* ------------------------------------------------------------------ */
/* One run                                                            */
/* ------------------------------------------------------------------ */

/**
 * Run one case in one state from a copy of the template; → {stdout, files}.
 * `root` holds the live home and the pristine stash (buildTemplate). raw: the snapshot holds the normalized text (a test that looks inside), not its hash.
 */
export async function runCase(root, c, state, { raw = false } = {}) {
  const home = path.join(root, "home");
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.cpSync(path.join(root, "stash"), home, { recursive: true });
  writeAdEntries(home, state);
  c.seed?.(home);
  applyEnv(home, state);
  const cwd = process.cwd();
  process.chdir(project(home));
  const opts = { host: state.host === "codex" ? "codex" : null, plugin: state.plugin, memoryOnly: state.launched };
  let r;
  try {
    for (const [event, payload] of c.pre ?? []) await dispatchHook(event, JSON.stringify(payload(home)), opts);
    r = await dispatchHook(c.event, c.raw ?? JSON.stringify(c.payload(home)), opts);
  } finally {
    process.chdir(cwd);
  }
  closeDb();
  const norm = normalizer(root);
  const files = await snapshot(home, norm, raw);
  return { stdout: norm(r.text), files };
}

export const newRoot = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-dispatch-golden-")));

/* ------------------------------------------------------------------ */
/* The test side: one golden file per (plugin, host) group            */
/* ------------------------------------------------------------------ */

const caseKey = (s, c) => `${stateName(s)} | ${c.name}`;
export const GOLDEN_GROUPS = Object.freeze(["plugin-claude", "plugin-codex", "plain-claude", "plain-codex"]);
export const groupOf = (s) => `${s.plugin ? "plugin" : "plain"}-${s.host}`;
export const goldenFile = (group) => path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "test", "golden", `dispatch-table-${group}.json`);

/** Every record of one group: {key: {stdout, digest}}. */
export async function recordGroup(group) {
  const root = newRoot();
  try {
    await buildTemplate(root);
    const out = {};
    for (const s of STATES.filter((x) => groupOf(x) === group)) {
      for (const c of CASES) {
        const r = await runCase(root, c, s);
        out[caseKey(s, c)] = { stdout: r.stdout, digest: sha(JSON.stringify(r.files)), files: r.files };
      }
    }
    return out;
  } finally {
    closeDb();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

/** The golden's compact form: stdout once per distinct text, and a short digest of the state snapshot. */
export const compact = (records) => {
  const outs = [...new Set(Object.values(records).map((r) => r.stdout))];
  const map = {};
  for (const k of Object.keys(records).sort()) map[k] = [outs.indexOf(records[k].stdout), records[k].digest];
  return JSON.stringify({ outs, map }, null, 0).replace(/\],"/g, '],\n"').replace(/"map":\{/, '"map":{\n') + "\n";
};
