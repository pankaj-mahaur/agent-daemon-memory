// The triggers (13 W3): the typed command, an end phrase in the prompt hook, one Stop block
// per session, the SessionEnd marker, the PreCompact snapshot, the next-start offer, the
// queue line, modes and opt-outs, and the shared Stop route (verify wins a same-turn block).
// Each test runs the real dispatcher in process on a temp HOME.

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, hoBody, writeTranscript, user, assistant, toolUse, SCRUB_ENV } from "../testkit/wrapup-fixtures.mjs";
import { dispatchHook } from "../src/api/hooks.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";
import { readSession, listPending } from "../src/wrapup/state.mjs";
import { addProposal, listProposals } from "../src/wrapup/store.mjs";
import { stopReason } from "../src/wrapup/hooks.mjs";
import { runStopSteps, STEPS } from "../src/hooks/stop-steps.mjs";
import { isGeneratedPrompt } from "../src/hooks/generated-prompts.mjs";
import { setMode } from "../src/wrapup/config.mjs";
import { sha256 } from "../src/wrapup/util.mjs";

const world = makeWorld();
after(() => world.cleanup());
const P = world.project;
let n = 0;
let sid;
beforeEach(async () => {
  sid = `sess-${++n}`;
  for (const k of SCRUB_ENV) delete process.env[k];
  await world.reset();
});

const run = async (event, extra) => (await dispatchHook(event, { session_id: sid, cwd: P, ...extra }, { host: "claude-code" })).output;
const prompt = (text, extra = {}) => run("prompt.submit", { hook_event_name: "UserPromptSubmit", prompt: text, ...extra });
const stop = (extra = {}) => run("stop", { hook_event_name: "Stop", ...extra });
const editedTranscript = (name = `t-${sid}`) =>
  writeTranscript(world, name, [user("fix the parser"), assistant([toolUse("Edit", { file_path: path.join(P, "src/parser.js") }, "e1"), { type: "text", text: "done" }])]);
const chatTranscript = (name = `c-${sid}`) => writeTranscript(world, name, [user("what is parse?"), assistant("a function")]);

test("an end phrase after real work: one Stop block, once per session, a Stop reason with no command", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix the parser please", { transcript_path });
  assert.deepEqual(await stop({ transcript_path }), {}, "no end phrase yet: nothing");
  await prompt("thanks, bye", { transcript_path });
  const first = await stop({ transcript_path });
  assert.equal(first.decision, "block");
  assert.equal(first.reason, stopReason(sid));
  assert.ok(first.reason.includes(`"${sid}"`), "the reason names the session, so the brief is that session's");
  assert.ok(!/npx|review|`|\bad\b|--/.test(first.reason), "a model-visible reason names no command");
  assert.ok(isGeneratedPrompt(first.reason) && isGeneratedPrompt(`Stop hook feedback:\n${first.reason}`), "the reason is a generated prompt, never captured as the user's");
  assert.match(first.systemMessage, /saving what this session learned/);
  assert.equal(readSession(P, sid).status, "blocked");
  // the continuation turn's Stop (stop_hook_active): no second block; one user-only notice at most
  assert.equal((await stop({ transcript_path, stop_hook_active: true })).decision, undefined);
  assert.equal(readSession(P, sid).status, "done");
  // later: another bye, another Stop, the same session: never again
  await prompt("ok really, bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, undefined);
  assert.equal(readSession(P, sid).status, "done");
});

test("after the pass, the user gets one notice with the saved count (and none when nothing was saved)", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, "block");
  addProposal(P, { kind: "handoff", title: "handoff", body: "state", session: sid, flagged: false, flags: [] });
  addProposal(P, { kind: "doc-update", title: "readme", target: "README.md", edits: [], append: "x", session: sid, flagged: false, flags: [], base_sha256: "x" });
  const second = await stop({ transcript_path, stop_hook_active: true });
  assert.match(second.systemMessage, /^wrap-up: 2 proposals saved \(1 doc edit, 1 handoff\)\. Nothing is applied until you review it in your own terminal: npx -y agent-daemon-memory/);
  assert.deepEqual(await stop({ transcript_path, stop_hook_active: true }), {}, "once");
  // nothing saved → nothing shown
  sid = "sess-empty";
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  await stop({ transcript_path });
  assert.deepEqual(await stop({ transcript_path, stop_hook_active: true }), {});
});

test("a trivial session (no edits, no corrections) gets no pass; a later end after real work still does", async () => {
  const transcript_path = chatTranscript();
  await prompt("what is parse?", { transcript_path });
  await prompt("thanks, bye", { transcript_path });
  assert.deepEqual(await stop({ transcript_path }), {});
  assert.equal(readSession(P, sid).status ?? null, null, "still open");
  assert.equal(readSession(P, sid).end_signal, undefined, "the end signal is spent");
  fs.writeFileSync(transcript_path, fs.readFileSync(editedTranscript("again"), "utf8"));
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, "block");
});

test("a correction alone makes a session worth a pass", async () => {
  const transcript_path = chatTranscript();
  await prompt("no, actually we use pnpm in this repo, never npm", { transcript_path });
  assert.equal(readSession(P, sid).corrections, 1);
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, "block");
});

test("subagent, headless, worker and flow-run sessions are skipped", async () => {
  const transcript_path = editedTranscript();
  // a subagent's own prompt and Stop carry agent_id
  await prompt("bye", { transcript_path, agent_id: "a1" });
  assert.equal(readSession(P, sid), null, "a subagent prompt records nothing");
  for (const [env, why] of [[{ CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }, "headless"], [{ AD_WORKER: "1" }, "worker"], [{ CLAUDE_CODE_CHILD_SESSION: "1" }, "worker"], [{ AD_FLOW_RUN: "1" }, "flow-run"]]) {
    sid = `sess-skip-${why}-${Object.keys(env)[0]}`;
    Object.assign(process.env, env);
    try {
      await prompt("fix the parser", { transcript_path });
      await prompt("bye", { transcript_path });
      const r = await stop({ transcript_path });
      assert.equal(r.decision, undefined, why);
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
  }
  sid = "sess-flow";
  await prompt("/flow:build add a thing", { transcript_path });
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, undefined);
  assert.equal(readSession(P, sid).status, "skipped");
  assert.equal(readSession(P, sid).reason, "flow-run");
  const sub = await stop({ transcript_path, agent_id: "a2" });
  assert.equal(sub.decision, undefined);
});

test("modes: off writes nothing at all; offer only says so; AD_WRAPUP=off; read-only and stepping work modes only offer", async () => {
  const transcript_path = editedTranscript();
  assert.ok((await setMode("off")).ok);
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  assert.deepEqual(await stop({ transcript_path }), {});
  assert.equal(fs.existsSync(wrapupDir(P)), false, "off: no state, no marker, no notice");
  assert.deepEqual(await run("session.mark", { hook_event_name: "SessionEnd" }), {});
  assert.equal(fs.existsSync(wrapupDir(P)), false);

  await world.reset();
  process.env.AD_WRAPUP = "off";
  await prompt("fix it", { transcript_path });
  assert.equal(readSession(P, sid), null);
  delete process.env.AD_WRAPUP;

  // offer (set by the user's own terminal: widen with a token)
  const { realToken } = await import("../testkit/wrapup-fixtures.mjs");
  assert.ok((await setMode("offer", { token: await realToken() })).ok);
  sid = "sess-offer";
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  const o = await stop({ transcript_path });
  assert.equal(o.decision, undefined);
  assert.match(o.systemMessage, /Type \/agent-daemon-memory:wrap-up to save what it learned \(about 4-8k tokens\)/);

  assert.ok((await setMode("auto", { token: await realToken() })).ok);
  for (const [mode, expectBlock] of [["read-only", false], ["guided", false], ["step-through", false], ["nonstop", false], ["part-by-part", true], ["plan-only", true]]) {
    sid = `sess-wm-${mode}`;
    const key = (await import("node:crypto")).createHash("sha256").update(sid).digest("hex").slice(0, 32);
    fs.mkdirSync(path.join(world.root, "state", "work-modes"), { recursive: true });
    fs.writeFileSync(path.join(world.root, "state", "work-modes", `${key}.json`), JSON.stringify({ modes: [mode], source: "user" }));
    await prompt("fix it", { transcript_path });
    await prompt("bye", { transcript_path });
    assert.equal((await stop({ transcript_path })).decision === "block", expectBlock, mode);
  }
});

test("widening the mode needs the review token; narrowing doesn't; a damaged file reads as offer", async () => {
  const { configPath, readConfig, setKinds, setExclude } = await import("../src/wrapup/config.mjs");
  assert.equal(readConfig().mode, "auto", "the default is auto");
  assert.ok((await setMode("off")).ok);
  assert.match((await setMode("auto")).why, /your own terminal/);
  assert.match((await setMode("auto", { token: {} })).why, /your own terminal/, "a forged token");
  assert.equal((await setMode("off")).changed, false);
  assert.ok((await setKinds(["-skill", "-doc-new"])).ok);
  assert.deepEqual(readConfig().off.sort(), ["doc-new", "skill-lesson", "skill-new", "skill-retire", "skill-update"]);
  assert.match((await setKinds(["+skill"])).why, /your own terminal/);
  assert.ok((await setExclude({ add: "docs/internal/" })).ok);
  assert.match((await setExclude({ remove: "docs/internal/" })).why, /your own terminal/);
  fs.writeFileSync(configPath(), "{ not json");
  assert.deepEqual({ mode: readConfig().mode, damaged: readConfig().damaged }, { mode: "offer", damaged: true });
  assert.match((await setMode("auto")).why, /your own terminal/, "a damaged file never widens");
});

test("verify wins a same-turn block; the wrap-up waits and its once is not spent", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  const verify = { name: "verify-stop", run: async () => ({ decision: "block", reason: "Verification: a claim has no evidence.", systemMessage: "verify: blocked" }) };
  const wrap = STEPS.find((s) => s.name === "wrapup-stop");
  const ctx = { input: { session_id: sid, cwd: P, transcript_path }, cwd: P, env: process.env, version: null };
  const r = await runStopSteps(ctx, [verify, wrap]);
  assert.equal(r.reason, "Verification: a claim has no evidence.");
  assert.equal(readSession(P, sid).status ?? null, null, "wrap-up didn't run, so it didn't spend its block");
  // the next Stop, with verify quiet: wrap-up blocks
  const quiet = { name: "verify-stop", run: async () => ({}) };
  assert.equal((await runStopSteps(ctx, [quiet, wrap])).decision, "block");
  // when only user-facing lines come back they are joined; a block keeps the earlier lines
  const say = (m) => ({ name: m, run: async () => ({ systemMessage: m }) });
  assert.deepEqual(await runStopSteps(ctx, [say("a"), say("b")]), { systemMessage: "a\nb" });
  assert.equal((await runStopSteps(ctx, [say("a"), { name: "blk", run: async () => ({ decision: "block", reason: "r", systemMessage: "b" }) }])).systemMessage, "a\nb");
  // a throwing step never takes the turn down
  assert.deepEqual(await runStopSteps(ctx, [{ name: "boom", run: async () => { throw new Error("x"); } }]), {});
  // inside someone's block (stop_hook_active) wrap-up never blocks
  sid = "sess-inner";
  await prompt("fix it", { transcript_path });
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path, stop_hook_active: true })).decision, undefined);
  assert.equal((await stop({ transcript_path })).decision, "block");
});

test("the typed command: /wrap-up marks the session, skip closes it, and the notice follows the pass", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix it", { transcript_path });
  await prompt("/agent-daemon-memory:wrap-up", { transcript_path });
  assert.equal(readSession(P, sid).status, "typed");
  assert.equal(readSession(P, sid).typed, 1, "the command isn't a typed turn of work");
  addProposal(P, { kind: "learning", title: "t", text: "use pnpm in this repo", session: sid, flagged: false, flags: [] });
  const r = await stop({ transcript_path });
  assert.match(r.systemMessage, /^wrap-up: 1 proposal saved \(1 note\)/);
  assert.deepEqual(await stop({ transcript_path }), {}, "once");
  // "bye" after a typed pass is no second pass
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, undefined);

  sid = "sess-skip";
  await prompt("fix it", { transcript_path });
  const s = await prompt("/wrap-up skip", { transcript_path });
  assert.match(s.systemMessage, /skipped for this session/);
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, undefined);
  assert.equal(readSession(P, sid).status, "skipped");

  sid = "sess-noword";
  await prompt("fix it, no wrap-up this time", { transcript_path });
  await prompt("bye", { transcript_path });
  assert.equal((await stop({ transcript_path })).decision, undefined);
});

test("SessionEnd leaves one marker for a session that did something; the next start offers it once", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix the parser", { transcript_path });
  await run("session.mark", { hook_event_name: "SessionEnd", transcript_path, reason: "other" });
  const [m] = listPending(P);
  assert.equal(m.session, sid);
  assert.equal(m.edits, true);
  assert.equal(m.transcript, transcript_path);
  const first = sid;
  sid = "sess-next";
  const a = await run("session.start", { hook_event_name: "SessionStart", source: "startup" });
  assert.match(a.systemMessage ?? "", /your last session ended without a wrap-up\. Type \/agent-daemon-memory:wrap-up --last/);
  sid = "sess-next2";
  const b = await run("session.start", { hook_event_name: "SessionStart", source: "startup" });
  assert.ok(!/ended without a wrap-up/.test(b.systemMessage ?? ""), "offered once");
  assert.ok(listPending(P).find((x) => x.session === first).offered_at);

  // a trivial session, a session that got a pass, a skipped one and a headless one leave no marker
  for (const [name, setup] of [["triv", () => prompt("what is parse?", { transcript_path: chatTranscript("c2") })], ["done", async () => { await prompt("fix it", { transcript_path }); await prompt("bye", { transcript_path }); await stop({ transcript_path }); }], ["skip", async () => { await prompt("fix it", { transcript_path }); await prompt("/wrap-up skip", { transcript_path }); }]]) {
    sid = `sess-nm-${name}`;
    await setup();
    await run("session.mark", { hook_event_name: "SessionEnd", transcript_path: name === "triv" ? path.join(world.base, "c2.jsonl") : transcript_path });
    assert.ok(!listPending(P).some((x) => x.session === sid), name);
  }
  sid = "sess-headless";
  process.env.CLAUDE_CODE_ENTRYPOINT = "sdk-cli";
  try {
    await prompt("fix it", { transcript_path });
    await run("session.mark", { hook_event_name: "SessionEnd", transcript_path });
  } finally {
    delete process.env.CLAUDE_CODE_ENTRYPOINT;
  }
  assert.ok(!listPending(P).some((x) => x.session === sid));
});

test("PreCompact leaves a snapshot and never blocks", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix the parser", { transcript_path });
  const r = await run("pre.compact", { hook_event_name: "PreCompact", transcript_path });
  assert.deepEqual(r, {});
  const f = path.join(wrapupDir(P), "snapshots", `${sid}.json`);
  const snap = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(snap.session, sid);
  assert.ok(snap.edits.some((e) => e.replace(/\\/g, "/").endsWith("src/parser.js")));
});

test("the start line: N proposals ready, daily, then weekly after three reminders; none for zero", async () => {
  const start = async () => (await run("session.start", { hook_event_name: "SessionStart", source: "startup" })).systemMessage ?? "";
  assert.ok(!/wrap-up/.test(await start()), "zero proposals: nothing");
  addProposal(P, { kind: "handoff", title: "h", body: hoBody("b"), session: "old", flagged: false, flags: [] });
  addProposal(P, { kind: "doc-update", title: "d", target: "README.md", edits: [], append: "x", session: "old", flagged: false, flags: [], base_sha256: sha256(fs.readFileSync(path.join(P, "README.md"), "utf8")) });
  const one = await start();
  assert.match(one, /wrap-up: 2 proposals ready \(1 doc edit, 1 handoff\)\. Review in your own terminal: npx -y agent-daemon-memory/);
  assert.ok(!/wrap-up/.test(await start()), "once a day");
  const { readJson, sub, writeJson } = await import("../src/wrapup/util.mjs");
  const f = path.join(sub(P, "ledger"), "reminder.json");
  assert.equal(readJson(f).n, 1);
  writeJson(f, { last: Date.now() - 2 * 86_400_000, n: 3 });
  assert.ok(!/wrap-up/.test(await start()), "after three reminders: weekly, not daily");
  writeJson(f, { last: Date.now() - 8 * 86_400_000, n: 3 });
  assert.match(await start(), /2 proposals ready/);
  // a headless session shows nothing
  writeJson(f, { last: 0, n: 0 });
  process.env.CLAUDE_CODE_ENTRYPOINT = "sdk-cli";
  try {
    assert.ok(!/wrap-up/.test(await start()));
  } finally {
    delete process.env.CLAUDE_CODE_ENTRYPOINT;
  }
  assert.equal(listProposals(P, { status: "pending" }).length, 2);
});

test("a prompt the host generated (the Stop feedback) is not typed text and is not counted", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix the parser", { transcript_path });
  const before = readSession(P, sid).typed;
  await prompt(`Stop hook feedback:\n${stopReason(sid)}`, { transcript_path });
  assert.equal(readSession(P, sid).typed, before);
});
