// API v2 (V6): the readers and writes ad needs instead of raw SQL. Each test has its own temp
// HOME and root; nothing reads the user's real state.

import { test, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMemory } from "../src/api/index.mjs";
import { launcherServes } from "../src/api/hooks.mjs";
import "./arm-seams.mjs";
import { testSeams } from "../src/memory/gate-env.mjs";
import { rawStore } from "./raw-store.mjs";
import { dispatchHook, closeHooks } from "../src/api/hooks.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-api-v6-")));
const mems = [];
after(() => {
  for (const m of mems) m.store.close();
  for (const k of Object.keys(testSeams)) delete testSeams[k];
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
afterEach(() => { for (const k of Object.keys(testSeams)) delete testSeams[k]; });

function memory(name, { appId = "ad", extraEnv = {} } = {}) {
  const home = path.join(base, name);
  const root = path.join(home, ".agent-daemon");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root, ...extraEnv };
  for (const k of ["AD_MEMORY_DB", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR", "CLAUDE_CONFIG_DIR"]) if (!(k in extraEnv)) delete env[k];
  const mem = createMemory({ appId, root, home, env });
  mems.push(mem);
  return { mem, root, home, project, env };
}
const terminal = { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }) };
const tty = (on) => {
  for (const k of Object.keys(testSeams)) delete testSeams[k];
  if (on) Object.assign(testSeams, terminal);
  else testSeams.isTTY = () => false;
};

test("store.sessions.list: newest first, digest status, project and status filters", async () => {
  const { mem, project, home } = memory("sessions");
  const other = path.join(home, "work", "other");
  fs.mkdirSync(other, { recursive: true });
  await mem.store.sessions.upsert({ id: "a", projectPath: project, startedAt: "2026-12-01T00:00:00Z", digestStatus: "digested" });
  await mem.store.sessions.upsert({ id: "b", projectPath: project, startedAt: "2026-12-02T00:00:00Z", digestStatus: "pending" });
  await mem.store.sessions.upsert({ id: "c", projectPath: other, startedAt: "2026-12-03T00:00:00Z", digestStatus: "pending" });
  assert.deepEqual((await mem.store.sessions.list()).map((s) => s.id), ["c", "b", "a"]);
  const mine = await mem.store.sessions.list({ cwd: project });
  assert.deepEqual(mine.map((s) => [s.id, s.digestStatus]), [["b", "pending"], ["a", "digested"]]);
  assert.equal(mine[0].projectPath, project);
  assert.deepEqual((await mem.store.sessions.list({ slug: mem.projects.slugOf(other) })).map((s) => s.id), ["c"]);
  assert.deepEqual((await mem.store.sessions.list({ status: "digested" })).map((s) => s.id), ["a"]);
  assert.equal((await mem.store.sessions.list({ limit: 1 })).length, 1);
});

test("learnings.list: scoped to one project (cwd or slug) or global; status, category, quarantine", async () => {
  const { mem, project, home } = memory("learnings");
  const other = path.join(home, "work", "other");
  fs.mkdirSync(path.join(other, ".git"), { recursive: true });
  const a = await mem.record({ text: "use pnpm in this repo", cwd: project, category: "preference" });
  const b = await mem.record({ text: "run the linter before commits", cwd: project });
  await mem.record({ text: "the other project's note", cwd: other });
  const handle = await rawStore(mem);
  handle.run("UPDATE learnings SET status = 'quarantined' WHERE id = ?", [b]);
  handle.run("INSERT INTO learnings (project_slug, category, text, status, accepted_by, global_accepted_at) VALUES (NULL, 'preference', 'a global note', 'active', 'review', ?)", [new Date().toISOString()]);

  const rows = await mem.learnings.list({ cwd: project });
  assert.deepEqual(rows.map((r) => r.id), [a], "quarantined left out unless asked; other project never");
  assert.equal(rows[0].status, "pending");
  assert.ok(Array.isArray(rows[0].tags));
  assert.deepEqual((await mem.learnings.list({ cwd: project, status: ["pending", "quarantined"] })).map((r) => r.id), [b, a]);
  assert.deepEqual((await mem.learnings.list({ slug: mem.projects.slugOf(project), category: "preference" })).map((r) => r.id), [a]);
  assert.deepEqual((await mem.learnings.list({ global: true })).map((r) => r.text), ["a global note"]);
  await assert.rejects(mem.learnings.list({}), /exactly one/);
  await assert.rejects(mem.learnings.list({ cwd: project, global: true }), /exactly one/);
  handle.run("UPDATE learnings SET status = 'hidden' WHERE id = ?", [a]);
  assert.deepEqual((await mem.learnings.list({ cwd: project })).map((r) => r.id), [], "only active and pending by default");
});

test("learnings.list outside ad: no quarantined or hidden rows, text as an agent would see it", async () => {
  const { mem, project } = memory("learnings-standalone", { appId: "standalone" });
  const id = await mem.record({ text: "keep the changelog short", cwd: project });
  const rows = await mem.learnings.list({ cwd: project });
  assert.deepEqual(rows.map((r) => r.id), [id]);
  assert.equal(typeof rows[0].text, "string");
  await assert.rejects(mem.learnings.list({ cwd: project, status: "quarantined" }), (e) => e.code === "AD_ONLY");
  await assert.rejects(mem.learnings.list({ cwd: project, status: ["pending", "hidden"] }), (e) => e.code === "AD_ONLY");
  assert.equal((await mem.learnings.list({ cwd: project, status: "pending" })).length, 1);
});

test("skills.failures: failed runs only, newest first, by skill", async () => {
  const { mem, project } = memory("failures");
  await mem.store.sessions.upsert({ id: "s1", projectPath: project, startedAt: new Date().toISOString() });
  await mem.skills.recordExecution({ sessionId: "s1", skillName: "tdd", succeeded: false, failureReason: "wrong" });
  await mem.skills.recordExecution({ sessionId: "s1", skillName: "tdd", succeeded: true });
  await mem.skills.recordExecution({ sessionId: "s1", skillName: "debug", succeeded: false, failureReason: "slow" });
  const all = await mem.skills.failures();
  assert.deepEqual(all.map((r) => r.skillName).sort(), ["debug", "tdd"]);
  const tdd = await mem.skills.failures({ skillName: "tdd" });
  assert.equal(tdd.length, 1);
  assert.equal(tdd[0].failureReason, "wrong");
  assert.equal(tdd[0].sessionId, "s1");
});

test("proposals: record (appId ad only) and list", async () => {
  const { mem } = memory("proposals");
  const id = await mem.proposals.record({ kind: "skill-update", title: "tdd.md", diff: "+x", sourceRunId: "run1" });
  assert.ok(id > 0);
  await mem.proposals.record({ kind: "skill-update", title: "debug.md" });
  const rows = await mem.proposals.list();
  assert.deepEqual(rows.map((r) => r.title), ["debug.md", "tdd.md"]);
  assert.deepEqual(rows.map((r) => [r.status, r.resolvedAt]), [["queued", null], ["queued", null]]);
  assert.equal(rows[1].diff, "+x");
  assert.deepEqual((await mem.proposals.list({ status: "accepted" })).map((r) => r.title), []);
  for (const status of ["accepted", "rejected", "expired", "done"]) {
    await assert.rejects(mem.proposals.record({ kind: "x", title: "t", status }), /only status "queued"/, status);
  }
  await assert.rejects(mem.proposals.record({ title: "t" }), /kind is required/);
  const alone = memory("proposals-standalone", { appId: "standalone" });
  await assert.rejects(alone.mem.proposals.record({ kind: "skill-update", title: "t" }), (e) => e.code === "AD_ONLY");
  assert.deepEqual(await alone.mem.proposals.list(), []);
});

test("review.remember: the user's note is active at once; refused for agents, without a terminal or token, and outside ad", async () => {
  const { mem, project } = memory("remember");
  tty(false);
  await assert.rejects(mem.review.remember(null, "prefer tabs", { cwd: project }), (e) => e.code === "REVIEW_REFUSED");
  tty(true);
  await assert.rejects(mem.review.remember(null, "prefer tabs", { cwd: project }), /review token/);
  tty(true);
  await assert.rejects(mem.review.remember({}, "prefer tabs", { cwd: project }), /review token/, "a look-alike token is no token");
  tty(true);
  const { token } = await mem.review.token();
  assert.ok(token);
  tty(true);
  const r = await mem.review.remember(token, "prefer tabs over spaces here", { cwd: project });
  assert.equal(r.status, "accepted");
  const rows = await mem.learnings.list({ cwd: project, status: "active" });
  assert.deepEqual(rows.map((x) => [x.id, x.origin, x.provenance]), [[r.id, "user", "user-cli"]]);
  assert.ok((await mem.recall({ cwd: project })).rows.some((x) => x.id === r.id), "served at once");

  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 11 * 60 * 1000;
    tty(true);
    await assert.rejects(mem.review.remember(token, "another note", { cwd: project }), /too old/, "a token older than 10 minutes");
  } finally {
    Date.now = realNow;
  }

  const shell = memory("remember-shell", { extraEnv: { AD_TOOL_SHELL: "1" } });
  tty(true);
  await assert.rejects(shell.mem.review.remember(token, "prefer tabs", { cwd: shell.project }), (e) => e.code === "REVIEW_REFUSED", "an agent's shell is refused even with a token");

  const alone = memory("remember-standalone", { appId: "standalone" });
  tty(true);
  await assert.rejects(alone.mem.review.remember(token, "prefer tabs", { cwd: alone.project }), (e) => e.code === "AD_ONLY");
});

test("user.representation: scope global and safeText", async () => {
  const { mem, project } = memory("profile");
  const handle = await rawStore(mem);
  const now = new Date().toISOString();
  handle.run("INSERT INTO learnings (project_slug, category, text, confidence, status, accepted_by, global_accepted_at) VALUES (NULL, 'pattern', 'prefers short replies', 0.9, 'active', 'review', ?)", [now]);
  const md = await mem.user.representation({ cwd: project, scope: "global", format: "markdown", compact: true, safeText: true });
  assert.match(md, /prefers short replies/);
  const g = await mem.user.representation({ scope: "global", format: "markdown" });
  assert.match(g, /prefers short replies/);
});

test("without a SQLite driver the list readers return empty results", () => {
  const { home, root, project } = memory("nodriver");
  const hooks = `data:text/javascript,${encodeURIComponent(
    'export async function resolve(s, c, n) { if (s === "better-sqlite3" || s === "node:sqlite") throw new Error("no driver"); return n(s, c); }',
  )}`;
  const reg = `data:text/javascript,${encodeURIComponent(`import { register } from "node:module"; register(${JSON.stringify(hooks)});`)}`;
  const script = `
    const { createMemory } = await import(${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src/api/index.mjs")).href)});
    const mem = createMemory({ appId: "ad", root: ${JSON.stringify(root)}, home: ${JSON.stringify(home)}, env: { HOME: ${JSON.stringify(home)} } });
    const cwd = ${JSON.stringify(project)};
    const out = {
      sessions: await mem.store.sessions.list(),
      learnings: await mem.learnings.list({ cwd }),
      proposals: await mem.proposals.list(),
      failures: await mem.skills.failures(),
      record: await mem.proposals.record({ kind: "skill-update", title: "t" }),
      profile: await mem.user.representation({ cwd }),
      markdown: await mem.user.representation({ cwd, format: "markdown" }),
    };
    console.log(JSON.stringify(out));`;
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.AD_SQLITE_DRIVER;
  const r = spawnSync(process.execPath, ["--import", reg, "--input-type=module", "-e", script], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split("\n").pop()), { sessions: [], learnings: [], proposals: [], failures: [], record: null, profile: null, markdown: "" });
});

test("hooks.launcherServes: a live launcher entry, matcher-aware, never a dead or conditional one", () => {
  const home = path.join(base, "launcher");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(project, { recursive: true });
  const launcher = path.join(home, ".agent-daemon", "memory", "launch", "run.mjs");
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(launcher, "");
  const cmd = (ev) => `node "${launcher}" hook ${ev} --host claude-code`;
  const settings = {
    hooks: {
      PreToolUse: [{ matcher: "Bash|Edit", hooks: [{ type: "command", command: cmd("tool.before") }] }],
      PostToolUse: [{ matcher: "mcp__.*", hooks: [{ type: "command", command: cmd("tool.after") }] }],
      SessionStart: [{ hooks: [{ type: "command", command: cmd("session.start"), if: "x" }] }],
      UserPromptSubmit: [{ hooks: [{ type: "command", command: `node "${path.join(home, "gone", "memory", "launch", "run.mjs")}" hook prompt.submit` }] }],
    },
  };
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify(settings));
  const env = { HOME: home };
  const ask = (o) => launcherServes({ home, env, cwd: project, ...o });
  assert.equal(ask({ event: "tool.before", toolName: "Bash" }), true);
  assert.equal(ask({ event: "PreToolUse", toolName: "Edit" }), true, "a host event works too");
  assert.equal(ask({ event: "tool.before", toolName: "Write" }), false, "the matcher doesn't take Write");
  assert.equal(ask({ event: "tool.before", toolName: "Bash", step: "rules-check" }), true);
  assert.equal(ask({ event: "tool.before", toolName: "Bash", step: "bash-pre-guard" }), false);
  assert.equal(ask({ event: "tool.after", toolName: "mcp__x__y" }), true, "a regex matcher");
  assert.equal(ask({ event: "tool.after", toolName: "Bash" }), false);
  assert.equal(ask({ event: "session.start" }), false, "an entry with an if condition doesn't count");
  assert.equal(ask({ event: "prompt.submit" }), false, "a dead launcher doesn't count");
  assert.equal(ask({ host: "another-host", event: "tool.before", toolName: "Bash" }), false);
  assert.equal(ask({ event: "tool.after", toolName: "mcp__" + "x".repeat(300) }), false, "an over-long tool name");
  fs.writeFileSync(path.join(path.dirname(launcher), "dists.json"), JSON.stringify({ disabledHosts: ["claude-code"] }));
  assert.equal(ask({ event: "tool.before", toolName: "Bash" }), false, "a host the launcher turned off");
  assert.equal(launcherServes({ home: path.join(base, "none"), env: { HOME: path.join(base, "none") }, cwd: project, event: "tool.before", toolName: "Bash" }), false);
});

test("hooks.closeHooks: the store an in-process dispatchHook opened is closed, no file of it held", () => {
  const home = path.join(base, "close-hooks");
  const root = path.join(home, ".agent-daemon");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const src = (f) => JSON.stringify(pathToFileURL(path.join(RUNTIME, f)).href);
  const script = `
    const { dispatchHook, closeHooks } = await import(${src("src/api/hooks.mjs")});
    const { db } = await import(${src("src/memory/episodic.mjs")});
    await dispatchHook("session.start", { session_id: "s1", cwd: ${JSON.stringify(project)}, hook_event_name: "SessionStart", source: "startup" });
    const h = await db();
    if (!h) throw new Error("no store");
    await closeHooks();
    let closed = false;
    try { h.get("SELECT 1 AS x"); } catch { closed = true; }
    await closeHooks(); // twice is fine
    const fs = await import("node:fs");
    // This process holds no file of the store any more. (Deleting the files would also depend
    // on the detached jobs the hook started, other processes that may still have them open.)
    const dbFile = ${JSON.stringify(path.join(root, "episodic.db"))};
    let held = 0;
    if (process.platform === "linux") {
      for (const fd of fs.readdirSync("/proc/self/fd")) {
        try { if (fs.readlinkSync("/proc/self/fd/" + fd).startsWith(dbFile)) held++; } catch {}
      }
    }
    console.log(JSON.stringify({ closed, held }));`;
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
  for (const k of ["AD_MEMORY_DB", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR", "CLAUDE_CONFIG_DIR", "AD_HOOK_NO_MIGRATE"]) delete env[k];
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { env, encoding: "utf8", cwd: project });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split("\n").pop()), { closed: true, held: 0 });
});

test("hooks.launcherServes: over-long or backtracking matchers never match", () => {
  const home = path.join(base, "launcher-redos");
  const launcher = path.join(home, ".agent-daemon", "memory", "launch", "run.mjs");
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(launcher, "");
  const entry = (matcher) => ({ matcher, hooks: [{ type: "command", command: `node "${launcher}" hook tool.before --host claude-code` }] });
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  const write = (matcher) => fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [entry(matcher)] } }));
  const ask = (toolName) => launcherServes({ home, env: { HOME: home }, cwd: path.join(home, "none"), event: "tool.before", toolName });
  write("(a+)+$");
  const t = Date.now();
  assert.equal(ask("a".repeat(40) + "!"), false);
  assert.ok(Date.now() - t < 1000, "no catastrophic backtracking");
  write("(x|y)*z");
  assert.equal(ask("xz"), false, "a quantified group is not run");
  write("B" + "a".repeat(300));
  assert.equal(ask("B" + "a".repeat(300)), false, "an over-long pattern");
  write("mcp__(x|y)__.*");
  assert.equal(ask("mcp__x__tool"), true, "a plain group without a quantifier still runs");
});

test("hooks.closeHooks waits for a dispatch in flight before closing", async () => {
  const home = path.join(base, "close-inflight");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, AD_ROOT: process.env.AD_ROOT };
  Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
  try {
    let done = false;
    const p = dispatchHook("session.start", { session_id: "s1", cwd: project, hook_event_name: "SessionStart", source: "startup" }).then((r) => ((done = true), r));
    await closeHooks();
    assert.equal(done, true, "the dispatch started before closeHooks finished first");
    assert.equal((await p).code, 0);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test("./hooks loads light: launcherServes without the API or the store", () => {
  const url = pathToFileURL(path.join(RUNTIME, "src/api/hooks.mjs")).href;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const t = performance.now(); await import(${JSON.stringify(url)}); console.log(performance.now() - t);`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(Number(r.stdout.trim()) < 1000, `import took ${r.stdout.trim()} ms`);
});
