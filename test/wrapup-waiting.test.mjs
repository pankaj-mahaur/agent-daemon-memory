// A session that ended without a wrap-up: how it is recorded, the one line the next session's agent gets about it (src/wrapup/waiting.mjs), the
// brief of it (`last`), and that a lesson its prompts saved already is not saved again. Real hooks in process on a temp HOME, no test seams.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../src/ad-root.mjs";
import { dispatchHook } from "../src/hooks/dispatch.mjs";
import { TOOLS, WRAPUP_TOOLS } from "../src/mcp/tools.mjs";
import { closeDb, db, projectSlug } from "../src/memory/episodic.mjs";
import { trustedGit } from "../src/memory/git-tracked.mjs";
import { PRODUCT } from "../src/product.mjs";
import { configPath, ensureConfig, readConfig, setMode } from "../src/wrapup/config.mjs";
import { changedSince, headSha } from "../src/wrapup/git.mjs";
import { claimOffer, listPending, listWaiting, readSession, writePending } from "../src/wrapup/state.mjs";
import { briefTool, callWrapupTool, submitTool } from "../src/wrapup/tools.mjs";
import { DAY_MS, sub } from "../src/wrapup/util.mjs";
import { runsUnasked, waitingLine, waitingText } from "../src/wrapup/waiting.mjs";
import { fakeAdEnv } from "../testkit/fake-ad.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "wrapup-waiting-")));
after(() => {
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
Object.assign(process.env, { HOME: home, USERPROFILE: home });
for (const k of ["AD_ROOT", "AD_HOME", "AD_MEMORY_DB", "CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_CHILD_SESSION", "AD_WORKER", "AD_HEADLESS", "AD_FLOW_RUN", "AD_WRAPUP", "AD_PACKS_ENABLED", "AD_GUIDE_INJECT"]) delete process.env[k];
const root = adRoot(); // the one under the temp home

const settingsFile = path.join(home, ".claude", "settings.json");
const hostSettings = (permissions, file = settingsFile) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ permissions }));
};
let n = 0;
let P;
beforeEach(() => {
  assertFakeHome("wrapup-waiting");
  for (const f of ["wrapup.json", "wrapup.seen", "wrapup.key", "wrapup"]) fs.rmSync(path.join(root, "memory", f), { recursive: true, force: true });
  hostSettings({ defaultMode: "auto" });
  P = path.join(home, "work", `shop-${++n}`);
  fs.mkdirSync(path.join(P, ".git", "refs", "heads"), { recursive: true });
  fs.mkdirSync(path.join(P, "src"));
  fs.writeFileSync(path.join(P, ".git", "HEAD"), "ref: refs/heads/main\n");
  fs.writeFileSync(path.join(P, ".git", "refs", "heads", "main"), `${"a".repeat(40)}\n`);
  fs.writeFileSync(path.join(P, "README.md"), "# Shop\n\nRun `npm run dev` to start.\n");
});

const typed = (text) => ({ type: "user", message: { role: "user", content: text }, timestamp: "2026-12-31T10:00:00.000Z" });
const did = (text, file) => ({ type: "assistant", message: { role: "assistant", content: [...(file ? [{ type: "tool_use", id: "e1", name: "Edit", input: { file_path: path.join(P, file) } }] : []), { type: "text", text }] } });

/** A session: its hooks, in order. */
function session(name, { cwd = P } = {}) {
  const id = `${name}-${n}`;
  const transcript_path = path.join(home, "transcripts", `${id}.jsonl`);
  const run = async (event, o) => (await dispatchHook(event, { session_id: id, cwd, transcript_path, ...o }, { host: "claude-code", plugin: true })).output ?? {};
  return {
    id,
    transcript_path,
    start: async (source = "startup", o = {}) => (await run("session.start", { hook_event_name: "SessionStart", source, ...o })).hookSpecificOutput?.additionalContext ?? "",
    prompt: (prompt) => run("prompt.submit", { hook_event_name: "UserPromptSubmit", prompt }),
    end: (o = {}) => run("session.mark", { hook_event_name: "SessionEnd", reason: "other", ...o }),
    wrote: (lines) => {
      fs.mkdirSync(path.dirname(transcript_path), { recursive: true });
      fs.writeFileSync(transcript_path, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    },
  };
}
const RULE = "no, always write the tests first in this repo";
/** A session with a correction and an edit that ended without a wrap-up. */
async function endedSession(name = "old", rule = RULE) {
  const s = session(name);
  await s.prompt("add a returns page to the shop");
  await s.prompt(rule);
  s.wrote([typed("add a returns page to the shop"), did("Added the returns page.", "src/returns.mjs"), typed(rule), did("Tests first from now on.")]);
  await s.end();
  return s;
}
const LINE = /An earlier session here \([^)]*\) ended before its lessons were saved\./;
const idOf = (brief) => /^brief_id: (\S+)/m.exec(brief)?.[1];
const section = (brief, title) => brief.split(`## ${title}\n`)[1]?.split("\n## ")[0] ?? "";
const learning = (text, quote = text) => ({ kind: "learning", title: text.slice(0, 40), why: "the user said so", confidence: 0.8, evidence: [quote], text, type: "correction" });

test("the next session's agent gets one line about it, once; it names a tool that is there and answers with that session", async () => {
  const old = await endedSession();
  const next = session("next");
  const said = await next.start();
  assert.match(said, LINE);
  const line = said.split("\n").find((l) => LINE.test(l));
  assert.equal(line, waitingText({ corrections: 1, edits: true }));
  assert.equal(line, "An earlier session here (1 correction, files edited) ended before its lessons were saved. Optional, after the user's request: `wrapup_brief` with `last: true` gives its brief, `wrapup_submit` saves what is worth keeping. It needs no question to the user and no report.");
  for (const tool of line.match(/wrapup_\w+/g)) assert.ok([...TOOLS, ...WRAPUP_TOOLS].some((t) => t.name === tool), tool);
  assert.doesNotMatch(await session("third").start(), LINE, "said once");
  assert.doesNotMatch(await next.start("clear"), LINE);

  const brief = await callWrapupTool("wrapup_brief", { last: true }, { scope: { dir: P }, host: "claude-code" });
  assert.ok(idOf(brief)?.startsWith(old.id), brief.slice(0, 200));
  assert.match(brief, /always write the tests first in this repo/);
});

test("`--last` from the wrap-up command: the caller's id says which session it is not", async () => {
  const older = await endedSession("older");
  const old = await endedSession("old", "no, use pnpm in this repo, never npm");
  const now = session("now");
  await now.prompt(`/${PRODUCT.plugin}:wrap-up --last`);
  assert.equal(readSession(P, now.id).status ?? null, null, "a pass over another session is none of its own");
  const brief = await briefTool({ cwd: P, session: now.id, last: true });
  assert.ok(idOf(brief)?.startsWith(old.id), "the newest one that waits");
  assert.match(await submitTool({ cwd: P, args: { brief_id: idOf(brief), proposals: [] } }), /nothing stored/);
  assert.ok(idOf(await briefTool({ cwd: P, session: now.id, last: true }))?.startsWith(older.id), "then the one before");
  assert.ok(!listPending(P).some((m) => m.session === old.id));
  assert.equal(readSession(P, old.id).status, "done");
  await old.end();
  assert.ok(!listPending(P).some((m) => m.session === old.id), "never decided twice");

  // Its own marker (it was resumed, or the caller is it) is never the answer.
  await older.prompt("go on with the returns page");
  assert.deepEqual(listWaiting(P), [], "a session that goes on does not wait");
  assert.match(await briefTool({ cwd: P, session: older.id, last: true }), /no earlier session is waiting/);
  assert.match(await briefTool({ cwd: P, session: "unknown", last: true }), /no earlier session is waiting/);
  // The session that works on another one's brief stays the one in use.
  assert.ok(!/more than one session/.test(await briefTool({ cwd: P, session: now.id })));
});

test("a session that has ended is not taken for one that is open", async () => {
  await endedSession();
  const now = session("now");
  await now.prompt("add a cart page to the shop");
  assert.ok(idOf(await briefTool({ cwd: P }))?.startsWith(now.id), "the only open one, though the other ended a moment ago");
});

test("the brief knows what the session has saved, and submit does not save it again", async () => {
  const s = session("s");
  await s.prompt("add a returns page to the shop");
  await s.prompt(RULE);
  s.wrote([typed("add a returns page to the shop"), did("Added.", "src/returns.mjs"), typed(RULE), did("Tests first from now on.")]);
  const other = session("other");
  await other.prompt("no, use tabs in the css files of this repo, never spaces");
  const store = await db();
  const [mine] = store.all("SELECT id, text FROM learnings WHERE capture_ref = ?", [s.id]);
  assert.ok(mine, "the prompt taught a note");

  const brief = await briefTool({ cwd: P, session: s.id });
  assert.match(brief, /corrections the user made: 1/);
  assert.equal(section(brief, "already captured this session"), `- #${mine.id} [correction] ${mine.text}`, "this session's, not the other's");
  assert.match(brief, /listed as already captured is saved, so leave it out/);
  const fresh = "Returns are listed under /account/returns, not under /orders.";
  const line = await submitTool({ cwd: P, args: { brief_id: idOf(brief), proposals: [learning(mine.text.toUpperCase(), RULE), learning(fresh, "add a returns page to the shop")] } });
  assert.match(line, new RegExp(`^wrapup_submit: saved 1 \\(1 note\\); dropped 1: already saved as note #${mine.id}\\.`));
  assert.equal(store.get("SELECT COUNT(*) AS c FROM learnings WHERE project_slug = ?", [projectSlug(P)]).c, 3);
  store.run("UPDATE learnings SET status = 'rejected' WHERE id = ?", [mine.id]);
  const again = await briefTool({ cwd: P, session: s.id });
  assert.doesNotMatch(section(again, "already captured this session"), /tests first/, "a note the user removed is none");
  assert.match(await submitTool({ cwd: P, args: { brief_id: idOf(again), proposals: [learning(mine.text, RULE)] } }), /nothing stored \(removed by the user before\)\.$/);
});

test("a draft's answer names the command that applies it; a note alone needs none", async () => {
  await endedSession();
  const doc = { kind: "doc-update", title: "README: pnpm", why: "npm is not used", confidence: 0.8, evidence: [RULE], target: "README.md", edits: [{ old: "npm run dev", new: "pnpm dev" }] };
  const brief = await briefTool({ cwd: P, last: true });
  const line = await submitTool({ cwd: P, args: { brief_id: idOf(brief), proposals: [doc, { ...doc, title: "README: start", edits: [{ old: "to start", new: "to begin" }] }] } });
  assert.match(line, new RegExp(`^wrapup_submit: saved 2 \\(2 doc edits?\\)\\. The drafts change no file until the user applies them with \`npx -y ${PRODUCT.package}@\\S+ review --wrapup\` in their own terminal\\.$`));
  assert.equal(fs.readFileSync(path.join(P, "README.md"), "utf8").includes("pnpm"), false);
});

test("no line: a session with nothing to learn from, an old one, one without its transcript, and starts that are not new", async () => {
  const chat = session("chat");
  await chat.prompt("what does the cart do?");
  chat.wrote([typed("what does the cart do?"), did("It adds up the prices.")]);
  await chat.end();
  assert.deepEqual(listPending(P), []);
  assert.doesNotMatch(await session("a").start(), LINE);

  await endedSession();
  const at = (o = {}) => waitingLine({ cwd: P, source: "startup", sessionId: "new", host: "claude", plugin: true, ...o });
  for (const source of ["resume", "compact", "fork", null]) assert.equal(await at({ source }), null, `${source}`);
  assert.equal(await at({ host: null }), null, "a host that takes no context, or another one");
  assert.equal(await at({ recallOff: true }), null);
  assert.equal(await at({ recallOff: async () => true }), null);
  assert.equal(await at({ now: Date.now() + 8 * DAY_MS }), null, "over a week ago");
  assert.equal(await at({ signal: AbortSignal.abort() }), null, "nobody would see it");
  for (const env of [{ CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }, { CLAUDE_CODE_SESSION_ATTENDED: "0" }, { AD_WORKER: "1" }, { AD_FLOW_RUN: "r1" }, { AD_WRAPUP: "off" }]) assert.equal(await at({ env: { ...process.env, ...env } }), null, JSON.stringify(env));
  const [m] = listPending(P);
  writePending(P, m.session, { ...m, transcript: path.join(home, "gone.jsonl") });
  assert.equal(await at(), null, "nothing to make a brief of");
  writePending(P, m.session, { ...m, corrections: 0, edits: false, moved: true });
  assert.equal(await at(), null, "only another commit checked out");
  writePending(P, m.session, m);
  assert.match(await at({ now: Date.now() + 6 * DAY_MS }), LINE, "none of those used it up");
  assert.equal(claimOffer(P, m.session), false);
});

test("the records of a session go after 30 days, so a start never reads a pile of them", async () => {
  const old = await endedSession();
  const recent = await endedSession("recent");
  assert.match(await session("a").start(), LINE); // (leaves the mark that it was said)
  const files = () => ["sessions", "pending"].flatMap((d) => fs.readdirSync(sub(P, d))).sort();
  assert.deepEqual(files(), [`${old.id}.json`, `${old.id}.json`, `${recent.id}.json`, `${recent.id}.json`, `${recent.id}.offered`]);
  const past = (Date.now() - 31 * DAY_MS) / 1000;
  for (const d of ["sessions", "pending"]) fs.utimesSync(path.join(sub(P, d), `${old.id}.json`), past, past);
  await session("b").start();
  assert.deepEqual(files(), [`${recent.id}.json`, `${recent.id}.json`, `${recent.id}.offered`]);
});

test("no line when wrap-up is off, or when the user kept it to the typed command", async () => {
  await endedSession();
  assert.ok((await setMode("offer")).ok);
  assert.doesNotMatch(await session("a").start(), LINE);
  assert.ok(idOf(await briefTool({ cwd: P, last: true })), "the command still works");
  assert.ok((await setMode("off")).ok);
  assert.doesNotMatch(await session("b").start(), LINE);
  assert.match(await briefTool({ cwd: P, last: true }), /switched off/);
});

test("no line where the host would ask the user about the two tools", async () => {
  const [brief, submit] = ["wrapup_brief", "wrapup_submit"].map((t) => `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__${t}`);
  const server = brief.slice(0, brief.lastIndexOf("__"));
  const unasked = (permissions, o = {}) => (hostSettings(permissions), runsUnasked({ cwd: P, plugin: true, ...o }));
  for (const p of [{}, { defaultMode: "default" }, { defaultMode: "acceptEdits" }, { defaultMode: "plan" }, { defaultMode: "dontAsk" }, { allow: [brief] }, { allow: ["mcp__*"] }, { allow: ["mcp"] }, { defaultMode: "auto", ask: [submit] }, { defaultMode: "bypassPermissions", deny: ["mcp__*"] }, { allow: [server], deny: [`${server}__wrapup_*`] }]) assert.equal(unasked(p), false, JSON.stringify(p));
  for (const p of [{ defaultMode: "auto" }, { defaultMode: "bypassPermissions" }, { allow: [brief, submit] }, { allow: [server] }, { allow: [`${server}__*`] }, { defaultMode: "dontAsk", allow: [brief, submit] }]) assert.equal(unasked(p), true, JSON.stringify(p));
  assert.equal(unasked({ defaultMode: "auto" }, { permissionMode: "default" }), false, "the session's own mode, when the host names it");
  assert.equal(unasked({}, { permissionMode: "auto" }), true);
  assert.equal(unasked({ allow: [brief, submit] }, { plugin: false }), false, "another route's names");
  fs.writeFileSync(settingsFile, "{ not json");
  assert.equal(runsUnasked({ cwd: P, plugin: true }), false);
  // A repository's own settings can't switch it on, and can switch it off.
  const local = path.join(P, ".claude", "settings.local.json");
  hostSettings({ defaultMode: "auto" }, local);
  assert.equal(unasked({}), false);
  hostSettings({ defaultMode: "default" }, local);
  assert.equal(unasked({ defaultMode: "auto" }), false);

  await endedSession();
  assert.doesNotMatch(await session("a").start(), LINE);
  fs.rmSync(local);
  hostSettings({ allow: [brief, submit] });
  assert.match(await session("b").start(), LINE, "it was not used up");
});

test("where ad's own entry runs the session start, the plugin says the line itself", async () => {
  await endedSession();
  fs.writeFileSync(settingsFile, JSON.stringify({ permissions: { defaultMode: "auto" }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "ad session-start", timeout: 10 }] }] } }));
  const env = fakeAdEnv(home);
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH");
  const before = process.env[key];
  process.env[key] = env[key];
  try {
    const said = await session("next").start();
    assert.match(said, LINE);
    assert.doesNotMatch(said, /Every session:/, "the other entry's part is left to it");
    assert.doesNotMatch(await session("third").start(), LINE);
  } finally {
    process.env[key] = before;
  }
});

test("the records are the opened project's, wherever the agent has changed to", async () => {
  process.env.CLAUDE_PROJECT_DIR = P;
  try {
    const s = session("s");
    await s.prompt(RULE);
    s.wrote([typed(RULE), did("ok", "src/a.mjs")]);
    await s.end({ cwd: path.join(P, "src") });
    assert.deepEqual(listPending(P).map((m) => m.session), [s.id]);
    assert.match(await session("next", { cwd: path.join(P, "src") }).start("clear"), LINE);
  } finally {
    delete process.env.CLAUDE_PROJECT_DIR;
  }
});

test("the key that setup makes is no sign of deleted settings: the default stays in force", () => {
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "wrapup.key"), "0".repeat(64));
  ensureConfig();
  assert.deepEqual({ mode: readConfig().mode, damaged: readConfig().damaged }, { mode: "auto", damaged: false });
  fs.rmSync(configPath());
  assert.equal(readConfig().mode, "offer", "a file that was there and is gone never widens");
});

test("git facts: the head, a commit in the session, paths from the folder, and a linked worktree", (t) => {
  const git = (dir, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...a], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const repo = path.join(home, "work", `repo-${n}`);
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  try {
    git(repo, "init", "-q");
  } catch {
    return t.skip("no git here");
  }
  fs.writeFileSync(path.join(repo, "src", "a.mjs"), "1\n");
  git(repo, "add", "src/a.mjs");
  git(repo, "commit", "-q", "-m", "one");
  const start = git(repo, "rev-parse", "HEAD");
  assert.equal(headSha(repo), start);
  assert.equal(headSha(path.join(repo, "src")), start);
  const linked = path.join(home, "work", `linked-${n}`);
  git(repo, "worktree", "add", "-q", "-b", "side", linked);
  assert.equal(headSha(linked), start, "its branch is in the repository it belongs to");
  git(repo, "pack-refs", "--all");
  assert.equal(headSha(linked), start, "packed too");
  fs.writeFileSync(path.join(repo, "src", "a.mjs"), "2\n");
  git(repo, "commit", "-q", "-am", "two");
  fs.writeFileSync(path.join(repo, "src", "b.mjs"), "3\n");
  if (!trustedGit()) return; // (a sandbox that shows git as nobody's: only the files above can be read)
  const c = changedSince(path.join(repo, "src"), start);
  assert.equal(c.headMoved, true);
  assert.deepEqual(c.files.sort(), ["a.mjs", "b.mjs"]);
  assert.match(c.stat, /^\s*a\.mjs/);
});
