// packs-2 E1 latency: the skill log's two hooks, spawned as the host spawns them and timed against `node -e 0` (alternating; the check is on
// p50s, the in-suite limit doubled, as test/hook-latency.test.mjs). 120 skills are indexed: the prompt hook READS the index (one small
// file) and scores a prompt against all 120; the Skill-tool row looks one name up. Then the import graph of both hook modules: no SQLite,
// no git, no model, no network.
//
// Apart from the other latency files because spawned timings together crowd CI's 180 s per-file limit on a slow runner.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { check, fixture, measure } from "../testkit/hook-latency.mjs";
import { projectIdOf } from "../src/memory/projects.mjs";
import { refreshTail } from "../src/packs/evolve/hooks.mjs";
import { readIndex } from "../src/packs/skill-index.mjs";
import { adRoot } from "../src/ad-root.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOPICS = ["invoice", "calendar", "kubernetes", "migration", "telemetry", "cache", "payment", "search", "export", "scheduler", "webhook", "locale"];

function withSkills(fx, count) {
  const dir = path.join(fx.home, ".claude", "skills");
  for (let i = 0; i < count; i++) {
    const a = TOPICS[i % TOPICS.length];
    const b = TOPICS[(i * 5 + 3) % TOPICS.length];
    fs.mkdirSync(path.join(dir, `skill-${i}`), { recursive: true });
    fs.writeFileSync(path.join(dir, `skill-${i}`, "SKILL.md"), `---\nname: skill-${i}\ndescription: Use when working on ${a} ${b} handling number ${i}, including ${a} errors, ${b} retries and the ${a} ${b} report\n---\n\nBody ${i}.\n`);
  }
}

test("skill-log hooks with 120 skills indexed stay inside the hook latency limits", { timeout: 600_000 }, async (t) => {
  const fx = fixture();
  try {
    fx.env.CLAUDE_CONFIG_DIR = path.join(fx.home, ".claude");
    withSkills(fx, 120);
    const key = projectIdOf(fx.project, { create: true, env: fx.env });
    await refreshTail({ opts: { cwd: fx.project }, env: fx.env });
    const idx = readIndex({ root: adRoot({ env: fx.env }), projectKey: key });
    assert.equal(idx?.skills.length, 120, "the index holds all 120");
    const floor = [process.execPath, ["-e", "0"], "", fx.env];
    const claude = ["--host", "claude-code", "--plugin"];
    const common = { session_id: "lat-1", cwd: fx.project, transcript_path: path.join(fx.home, "transcript.jsonl"), prompt_id: "p1" };
    // A prompt that scores high against skill-0 (so the miss candidate is held, the heaviest path).
    const prompt = `please check the invoice calendar handling number 0 including invoice errors, calendar retries and the invoice calendar report`;
    const cases = [
      [" (Skill tool, 120 indexed)", "tool.before", ["skill.use", ...claude], { ...common, hook_event_name: "PreToolUse", tool_name: "Skill", tool_input: { skill: "skill-7" } }],
      [" (SKILL.md read, 120 indexed)", "tool.before", ["skill.use", ...claude], { ...common, hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: path.join(fx.home, ".claude", "skills", "skill-9", "SKILL.md") } }],
    ];
    const failed = [];
    for (const [label, budget, args, payload] of cases) {
      const m = measure([process.execPath, [HOOK_PATH, ...args], JSON.stringify(payload), fx.env], floor);
      const res = check(budget, m, m.floor, `claude${label}`);
      t.diagnostic(res.line);
      if (!res.ok) failed.push(res.line);
    }
    // The prompt hook: the whole prompt.submit with the log on and 120 indexed, against the same call with the log off (the log's own cost),
    // and against node itself within the prompt budget.
    const promptPayload = { ...common, hook_event_name: "UserPromptSubmit", prompt };
    const on = measure([process.execPath, [HOOK_PATH, "prompt.submit", ...claude], JSON.stringify(promptPayload), fx.env], floor);
    const res = check("prompt.submit", on, on.floor, "claude (prompt, log on, 120 indexed)");
    t.diagnostic(res.line);
    if (!res.ok) failed.push(res.line);
    const off = measure([process.execPath, [HOOK_PATH, "prompt.submit", ...claude], JSON.stringify(promptPayload), { ...fx.env, AD_EVOLVE_LOG: "off" }], floor);
    const own = on.hook - off.hook;
    t.diagnostic(`the log's own cost on a prompt: ${own.toFixed(0)} ms (log on ${on.hook.toFixed(0)}, off ${off.hook.toFixed(0)})`);
    // Generous: a spawn has noise of tens of milliseconds on a shared runner; the log's real work is a few reads and one small append.
    if (own > 60 * Math.max(1, on.floor / 45)) failed.push(`the log adds ${own.toFixed(0)} ms to a prompt (limit 60 ms scaled by the runner)`);
    assert.deepEqual(failed, []);
  } finally {
    fs.rmSync(fx.home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

// The static import graph from the hook entry points: every file reachable by a plain or dynamic relative import.
function graph(entry) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8").replace(/\/\/.*$/gm, "");
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g)) walk(path.resolve(path.dirname(file), m[1]));
  };
  walk(entry);
  return [...seen];
}

test("the hook modules import no SQLite, no git, no model and no network", () => {
  const entries = ["hooks.mjs", "log.mjs", "state.mjs", "notice.mjs"].map((f) => path.join(REPO, "src", "packs", "evolve", f)).concat(path.join(REPO, "src", "packs", "skill-index.mjs"), path.join(REPO, "src", "packs", "trigger-score.mjs"));
  const files = new Set(entries.flatMap(graph));
  const names = [...files].map((f) => path.relative(REPO, f).split(path.sep).join("/"));
  for (const bad of ["src/memory/sqlite.mjs", "src/memory/episodic.mjs", "src/verify/git-safe.mjs", "src/packs/git-facts.mjs", "src/wrapup/git.mjs"]) assert.ok(!names.includes(bad), `${bad} is reachable from a hook module: ${names.join(", ")}`);
  // Everything reachable: no SQLite, no network, no model. (The project registry's own lock code spawns a process for the machine's
  // identity: that is existing infrastructure, so child_process is checked only in the pack's own files below.)
  const NET = /better-sqlite3|node:sqlite|node:https?\b|node:net\b|node:dns|\bfetch\(|undici/i;
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, ""), NET, path.relative(REPO, f));
  for (const f of files.values()) if (/src\/packs\//.test(f.split(path.sep).join("/"))) assert.doesNotMatch(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, ""), /node:child_process|safeGit|spawn/, `pack file ${path.relative(REPO, f)}`);
  assert.ok(names.length > 5, names.join(", "));
});
