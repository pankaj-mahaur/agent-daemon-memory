// PL1: which session a plan belongs to (src/packs/plan/session.mjs; plan 4.1, spike S4).
//   Codex: the call's _meta.sessionId. Claude Code: CLAUDE_CODE_SESSION_ID in the server's environment, unless a /clear or /resume start newer
//   than the server's own names another session. With no id plan_write refuses and writes nothing; plan_get falls back to the project's newest open plan.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { driveServer, text } from "../testkit/mcp-client.mjs";
import { assertNoApproveCode } from "../testkit/plan-code.mjs";
import { tempHomeEnv, tmpDir, cleanup } from "../testkit/verify-fixtures.mjs";
import { isSnoozed, readCurrentSession, readPlanPointer, resolveSession, sessionHash, snoozeSession, validSession, writeCurrentSession, writePlanPointer } from "../src/packs/plan/session.mjs";

after(cleanup);
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-sess-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const freshRoot = () => {
  const root = path.join(TMP, `r-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return root;
};

test("a session id is a short printable string", () => {
  for (const ok of ["abc", "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab", "x".repeat(128)]) assert.equal(validSession(ok), true, ok);
  for (const bad of ["", null, undefined, 5, {}, "x".repeat(129), "a\nb", "a​b", "a\u0000b"]) assert.equal(validSession(bad), false, String(bad));
});

test("Codex: the id comes from the call's _meta; it wins over the environment", () => {
  const root = freshRoot();
  assert.deepEqual(resolveSession({ meta: { sessionId: "codex-s1" }, env: {}, root }), { session: "codex-s1", via: "meta" });
  assert.equal(resolveSession({ meta: { sessionId: "codex-s1" }, env: { CLAUDE_CODE_SESSION_ID: "claude-s1" }, root }).session, "codex-s1");
});

test("Claude Code: the environment's id; nothing at all is no session", () => {
  const root = freshRoot();
  assert.deepEqual(resolveSession({ meta: null, env: { CLAUDE_CODE_SESSION_ID: "claude-s1" }, root }), { session: "claude-s1", via: "env" });
  const none = resolveSession({ meta: { other: 1 }, env: {}, root });
  assert.equal(none.session, null);
  assert.match(none.why, /no session id/);
  for (const bad of [{ sessionId: 7 }, { sessionId: "" }, { sessionId: "a\nb" }, { sessionId: "x".repeat(200) }]) assert.equal(resolveSession({ meta: bad, env: {}, root }).session, null, JSON.stringify(bad).slice(0, 30));
});

test("after a /clear or a /resume start newer than the server, the pointer's session wins; a plain startup elsewhere does not", () => {
  const root = freshRoot();
  const env = { CLAUDE_CODE_SESSION_ID: "old-session" };
  const start = 1_000_000;
  for (const source of ["clear", "resume"]) {
    writeCurrentSession(root, "prj_P", { session: "new-session", source, ppid: 4242 }, start + 5000);
    assert.equal(resolveSession({ env, root, project: "prj_P", serverStart: start, ppid: 4242 }).session, "new-session", source);
  }
  writeCurrentSession(root, "prj_P", { session: "second-terminal", source: "startup", ppid: 4242 }, start + 5000);
  assert.equal(resolveSession({ env, root, project: "prj_P", serverStart: start, ppid: 4242 }).session, "old-session", "a startup in another terminal does not move this server");
  writeCurrentSession(root, "prj_P", { session: "new-session", source: "clear", ppid: 4242 }, start - 5000);
  assert.equal(resolveSession({ env, root, project: "prj_P", serverStart: start, ppid: 4242 }).session, "old-session", "a pointer older than the server is not about this server");
  writeCurrentSession(root, "prj_P", { session: "new-session", source: "clear", ppid: 4242 }, start + 5000);
  assert.equal(resolveSession({ env, root, project: "prj_Q", serverStart: start, ppid: 4242 }).session, "old-session", "another project's pointer is not read");
  assert.equal(resolveSession({ env: {}, root, project: "prj_P", serverStart: start, ppid: 4242 }).session, "new-session", "with no env id the pointer is the only signal there is");
  // another terminal's /clear (another host process) never moves this server; nor does a pointer that names no host process
  assert.equal(resolveSession({ env, root, project: "prj_P", serverStart: start, ppid: 9999 }).session, "old-session", "the hook's parent is not this server's parent");
  writeCurrentSession(root, "prj_P", { session: "new-session", source: "clear" }, start + 5000);
  assert.equal(resolveSession({ env, root, project: "prj_P", serverStart: start, ppid: 4242 }).session, "old-session", "no host process recorded: not used");
  assert.deepEqual(readCurrentSession(root, "prj_P").session, "new-session");
});

test("the state files: plan pointer, current session, snooze; garbage reads as absent", () => {
  const root = freshRoot();
  assert.equal(readPlanPointer(root, "s1"), null);
  assert.equal(writePlanPointer(root, "s1", { planId: "p-x", project: "prj_P" }, 5), true);
  assert.deepEqual(readPlanPointer(root, "s1"), { planId: "p-x", project: "prj_P", at: 5 });
  assert.equal(readPlanPointer(root, "s2"), null);
  assert.equal(writePlanPointer(root, "", { planId: "p-x", project: "prj_P" }), false);
  assert.equal(isSnoozed(root, "s1"), false);
  assert.equal(snoozeSession(root, "s1"), true);
  assert.equal(isSnoozed(root, "s1"), true);
  assert.equal(isSnoozed(root, "s2"), false);
  // a damaged pointer file reads as absent
  const f = path.join(root, "state", "packs", "current", `${sessionHash("s1")}.json`);
  fs.writeFileSync(f, "{not json");
  assert.equal(readPlanPointer(root, "s1"), null);
  fs.writeFileSync(f, JSON.stringify({ planId: 5, project: "p" }));
  assert.equal(readPlanPointer(root, "s1"), null);
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(root, "state", "packs", "snooze", `${sessionHash("s1")}.json`)).mode & 0o777, 0o600);
});

/* ------------------------------------------------------------------ the real server */
// Every check is on what the server answers (the same temp home answers each call), so the test does not need to know where the server keeps its files.

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } };
const call = (id, name, args, meta) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args, ...(meta ? { _meta: meta } : {}) } });
const PLAN = { action: "submit", title: "Rewrite the exporter", goal: "Stream it", files: [{ path: "index.js", mode: "new" }], checklist: ["write", "test"], acceptance: ["the export runs"] };
const ADOPTED = /\(from an earlier session in this project\)/;

function project(host = "claude-code") {
  const { env, home } = tempHomeEnv();
  const proj = fs.realpathSync.native(fs.mkdtempSync(path.join(home, "proj-")));
  fs.mkdirSync(path.join(proj, ".git"));
  const args = ["--project", proj, "--host", host];
  const ask = (session, requests, meta) => driveServer({ ...env, ...(session ? { CLAUDE_CODE_SESSION_ID: session } : {}) }, [INIT, ...requests], 20000, { args });
  return { ask };
}

test("server, Claude Code: plan_write uses CLAUDE_CODE_SESSION_ID: the plan is that session's, in every later process", async () => {
  const p = project();
  const first = await p.ask("claude-sess-1", [call(2, "plan_write", PLAN)]);
  assert.match(text(first[2]), /^Plan recorded\./);
  assert.match(text(first[2]), /not approved yet/);
  assert.match(text(first[2]), /plan status/);
  assertNoApproveCode(text(first[2]), "the server never tells the model the approve code");
  const same = await p.ask("claude-sess-1", [call(2, "plan_get", {})]);
  assert.match(text(same[2]), /Plan \(id p-/);
  assert.doesNotMatch(text(same[2]), ADOPTED, "bound to this session by its pointer");
  const other = await p.ask("claude-sess-2", [call(2, "plan_get", {})]);
  assert.match(text(other[2]), ADOPTED, "another session sees it as an earlier session's");
});

test("server, Codex: the id comes from _meta.sessionId on the call, with no environment variable", async () => {
  const p = project("codex");
  const first = await p.ask(null, [call(2, "plan_write", PLAN, { sessionId: "codex-thread-9" })]);
  assert.match(text(first[2]), /^Plan recorded\./);
  const same = await p.ask(null, [call(2, "plan_get", {}, { sessionId: "codex-thread-9" })]);
  assert.doesNotMatch(text(same[2]), ADOPTED);
  const other = await p.ask(null, [call(2, "plan_get", {}, { sessionId: "codex-thread-10" })]);
  assert.match(text(other[2]), ADOPTED);
  // the call's own id beats a stale environment one
  const both = await p.ask("stale-env-id", [call(2, "plan_get", {}, { sessionId: "codex-thread-9" })]);
  assert.doesNotMatch(text(both[2]), ADOPTED);
});

test("server: with no session id plan_write and amend write nothing and say so; plan_get still shows the project's newest open plan", async () => {
  const p = project();
  await p.ask("claude-sess-1", [call(2, "plan_write", PLAN)]);
  const res = await p.ask(null, [call(2, "plan_write", { ...PLAN, title: "Second plan" }), call(3, "plan_get", {}), call(4, "plan_write", { action: "amend", note: "n" })]);
  assert.match(text(res[2]), /^plan_write: this host gave the server no session id/);
  assert.match(text(res[2]), /Nothing was written/);
  assert.match(text(res[4]), /no session id/);
  assert.match(text(res[3]), ADOPTED);
  assert.match(text(res[3]), /Rewrite the exporter/);
  const check = await p.ask("claude-sess-1", [call(2, "plan_get", {})]);
  assert.doesNotMatch(text(check[2]), /Second plan/, "the refused submit stored nothing");
});

test("server: a second session adopts the project's open plan when it amends, and is bound to it from then on", async () => {
  const p = project();
  await p.ask("claude-sess-1", [call(2, "plan_write", PLAN)]);
  const res = await p.ask("claude-sess-2", [call(2, "plan_get", {}), call(3, "plan_write", { action: "amend", note: "from the second session" })]);
  assert.match(text(res[2]), ADOPTED);
  assert.match(text(res[3]), /Plan updated/);
  const after = await p.ask("claude-sess-2", [call(2, "plan_get", {})]);
  assert.doesNotMatch(text(after[2]), ADOPTED, "now its own");
  assert.match(text(after[2]), /note_1: from the second session/);
});

test("server: a project with no plan answers that, and plan_write without a session is refused before anything is stored", async () => {
  const p = project();
  const res = await p.ask("claude-sess-1", [call(2, "plan_get", {})]);
  assert.match(text(res[2]), /No plan for this project yet|No open plan/);
  const none = await p.ask(null, [call(2, "plan_write", PLAN), call(3, "plan_get", {})]);
  assert.match(text(none[2]), /no session id/);
  assert.match(text(none[3]), /No plan for this project yet|No open plan/);
});
