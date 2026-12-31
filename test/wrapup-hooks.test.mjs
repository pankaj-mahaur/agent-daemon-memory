// The wrap-up's hooks: who is recorded, and the modes. (What they do on Stop, SessionEnd and the
// next start: stop-quiet.test.mjs.)
// Each test runs the real dispatcher in process on a temp HOME.

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, writeTranscript, user, assistant, toolUse, SCRUB_ENV } from "../testkit/wrapup-fixtures.mjs";
import { dispatchHook } from "../src/api/hooks.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";
import { readSession } from "../src/wrapup/state.mjs";
import { setMode } from "../src/wrapup/config.mjs";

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

test("a subagent's or a worker's prompt records nothing", async () => {
  const transcript_path = editedTranscript();
  await prompt("fix the parser", { transcript_path, agent_id: "a1" });
  assert.equal(readSession(P, sid), null, "a subagent prompt records nothing");
  process.env.AD_WORKER = "1";
  try {
    await prompt("fix the parser", { transcript_path });
  } finally {
    delete process.env.AD_WORKER;
  }
  assert.equal(readSession(P, sid), null, "nor does a worker's");
});

test("a session the user sits in front of is recorded with the variable Claude Code sets in every hook", async () => {
  process.env.CLAUDE_CODE_CHILD_SESSION = "1";
  try {
    await prompt("no, use pnpm, not npm", { transcript_path: editedTranscript() });
  } finally {
    delete process.env.CLAUDE_CODE_CHILD_SESSION;
  }
  assert.equal(readSession(P, sid)?.typed, 1);
  assert.equal(readSession(P, sid)?.corrections, 1, "heard by the same ear as the notes");
});

test("off writes nothing at all, and AD_WRAPUP=off is the same", async () => {
  const transcript_path = editedTranscript();
  assert.ok((await setMode("off")).ok);
  await prompt("fix it", { transcript_path });
  assert.deepEqual(await stop({ transcript_path }), {});
  assert.equal(fs.existsSync(wrapupDir(P)), false, "off: no state, no marker");
  assert.deepEqual(await run("session.mark", { hook_event_name: "SessionEnd" }), {});
  assert.equal(fs.existsSync(wrapupDir(P)), false);

  await world.reset();
  process.env.AD_WRAPUP = "off";
  await prompt("fix it", { transcript_path });
  assert.equal(readSession(P, sid), null);
  delete process.env.AD_WRAPUP;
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

