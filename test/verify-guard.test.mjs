// P7: the verify trust guard (PreToolUse), the opt-in recorder (PostToolUse Bash) and
// verify_status. The guard asks only, once per file per session, only while a verify run
// is active; nonstop records instead; the plugin copy stands aside for setup's entry.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { verifyGuard, parsePatch, guardApplies, fileKey, absOf, showPath } from "../src/verify/guard.mjs";
import { setRunState, clearRunState, verifyDir, sessionSummaryPath, writePrivate, runStatePath, bindSession, takeBoundSession } from "../src/verify/state.mjs";
import { setVerifySetting, verifySetting } from "../src/verify/settings.mjs";
import { writeMode } from "../src/hooks/work-mode.mjs";
import { recordBash, isTestRun } from "../src/verify/recorder.mjs";
import { verifyStatus } from "../src/verify/status.mjs";
import { HOOK_PATH, routesFor, ALWAYS_STEPS } from "../src/hooks/routes.mjs";
import { verifyCommand } from "../src/memory-install/command-skills.mjs";
import { fixture, touch, tempHomeEnv, trustRepo } from "../testkit/verify-fixtures.mjs";

// The other hook host (no asks; a patch tool), by its key in the route table.
const OTHER_HOST = Object.keys(ALWAYS_STEPS).find((h) => h !== "claude");

const OLD = `import { f } from "../src/f.js";
it("adds", () => {
  expect(f(1)).toBe(2);
  expect(f(2)).toBe(3);
});
`;

function fx({ run = true, mode = "auto" } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ad-vguard-"));
  const root = path.join(home, "ad-root");
  const project = path.join(home, "app");
  fs.mkdirSync(path.join(project, "test"), { recursive: true });
  fs.mkdirSync(path.join(project, "src"), { recursive: true });
  fs.writeFileSync(path.join(project, "test", "f.test.js"), OLD);
  fs.writeFileSync(path.join(project, "test", "g.test.js"), OLD);
  fs.writeFileSync(path.join(project, "src", "f.js"), "export const f = (x) => x + 1;\n");
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
  for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "CLAUDE_PROJECT_DIR", "AD_VERIFY_GUARD", "AD_VERIFY_RECORDER", "AD_VERIFY_MODE", "AD_HOOK_HOST", "AD_MEMORY_DB", "AD_TOOL_SHELL", "AD_SESSION_ID"]) delete env[k];
  if (run) {
    const sessionSummary = writePrivate(sessionSummaryPath(project, "s1", { env }), "# Verify summary\n\nAll selected checks passed.\n");
    setRunState(project, "s1", { budget: "agent", mode, verdict: "pass", sessionSummary }, { env });
  }
  const done = () => fs.rmSync(home, { recursive: true, force: true });
  return { home, root, project, env, done };
}

const call = (project, tool_name, tool_input, extra = {}) => ({ session_id: "s1", cwd: project, hook_event_name: "PreToolUse", permission_mode: "default", tool_name, tool_input, ...extra });
const asked = (out) => out?.hookSpecificOutput?.permissionDecision === "ask";
const reason = (out) => out?.hookSpecificOutput?.permissionDecisionReason ?? "";
const testFile = (p) => path.join(p, "test", "f.test.js");

// ---------------------------------------------------------------- each tamper kind, each tool

const TAMPERS = {
  "skip-added": OLD.replace('it("adds"', 'it.skip("adds"'),
  "only-added": OLD.replace('it("adds"', 'it.only("adds"'),
  "xfail-added": OLD.replace('it("adds"', 'it.failing("adds"'),
  "weak-assertion": OLD.replace("expect(f(1)).toBe(2);", "expect(f(1)).toBeTruthy();"),
  "assertions-dropped": OLD.replace("  expect(f(2)).toBe(3);\n", ""),
};

for (const [kind, next] of Object.entries(TAMPERS)) {
  test(`guard asks on ${kind}: Write, Edit, MultiEdit, apply_patch`, async () => {
    const { project, env, done } = fx();
    try {
      const file = testFile(project);
      const cases = {
        Write: call(project, "Write", { file_path: file, content: next }),
        Edit: call(project, "Edit", { file_path: file, old_string: OLD, new_string: next }),
        MultiEdit: call(project, "MultiEdit", { file_path: file, edits: [{ old_string: OLD, new_string: next }] }),
        apply_patch: call(project, "apply_patch", { command: ["apply_patch", `*** Begin Patch\n*** Update File: test/f.test.js\n@@\n${OLD.trimEnd().split("\n").map((l) => `-${l}`).join("\n")}\n${next.trimEnd().split("\n").map((l) => `+${l}`).join("\n")}\n*** End Patch`] }),
      };
      let i = 0;
      for (const [tool, input] of Object.entries(cases)) {
        // A fresh session per tool: once per file per session.
        const sid = `s-${kind}-${i++}`;
        setRunState(project, sid, { budget: "agent", mode: "auto", verdict: "pass" }, { env });
        const out = await verifyGuard({ ...input, session_id: sid }, { env });
        assert.ok(asked(out), `${tool} ${kind}: ${JSON.stringify(out)}`);
        assert.match(reason(out), new RegExp(kind));
        assert.notEqual(out.hookSpecificOutput.permissionDecision, "deny");
        assert.equal(reason(out).split("\n").length, 1);
      }
    } finally {
      done();
    }
  });
}

test("guard: a clean test edit, a code file and a non-edit tool say nothing", async () => {
  const { project, env, done } = fx();
  try {
    const file = testFile(project);
    assert.equal(await verifyGuard(call(project, "Edit", { file_path: file, old_string: "toBe(3)", new_string: "toBe(3);\n  expect(f(3)).toBe(4)" }), { env }), null);
    assert.equal(await verifyGuard(call(project, "Write", { file_path: path.join(project, "src", "f.js"), content: "it.skip('x', () => {})\n" }), { env }), null);
    assert.equal(await verifyGuard(call(project, "Read", { file_path: file }), { env }), null);
  } finally {
    done();
  }
});

test("guard is a no-op without an active verify run (missing, other session, expired)", async () => {
  const { project, env, done } = fx({ run: false });
  try {
    const input = call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] });
    assert.equal(await verifyGuard(input, { env }), null);
    setRunState(project, "other", { budget: "agent" }, { env });
    setRunState(project, "undefined", { budget: "agent" }, { env });
    const { session_id, ...noSession } = input;
    assert.equal(await verifyGuard(noSession, { env }), null);
    assert.equal(await verifyGuard(input, { env }), null);
    setRunState(project, "s1", { budget: "agent" }, { env, now: Date.now() - 3 * 60 * 60 * 1000 });
    assert.equal(await verifyGuard(input, { env }), null);
    setRunState(project, "s1", { budget: "agent" }, { env });
    assert.ok(asked(await verifyGuard(input, { env })));
    clearRunState(project, "s1", { env });
    assert.equal(await verifyGuard({ ...input, tool_input: { file_path: path.join(project, "test", "g.test.js"), content: TAMPERS["skip-added"] } }, { env }), null);
  } finally {
    done();
  }
});

test("guard asks on every distinct weakening and on a retry of a denied edit; one call reaching both entries is one ask (audit: once per file)", async () => {
  const { project, env, done } = fx();
  try {
    const w = (file, sid = "s1") => verifyGuard({ ...call(project, "Write", { file_path: file, content: TAMPERS["only-added"] }), session_id: sid }, { env });
    assert.ok(asked(await w(testFile(project))));
    assert.equal(await w(testFile(project)), null);
    assert.equal(await w(path.join(project, "test", "..", "test", "f.test.js")), null);
    assert.ok(asked(await w(path.join(project, "test", "g.test.js"))));
    setRunState(project, "s2", { budget: "agent" }, { env });
    assert.ok(asked(await w(testFile(project), "s2")));
    // Two at once: one ask.
    setRunState(project, "s3", { budget: "agent" }, { env });
    const both = await Promise.all([w(testFile(project), "s3"), w(testFile(project), "s3")]);
    assert.equal(both.filter(asked).length, 1);
    // A retry of a denied edit (a new tool call, the same weakening) asks again; the same call twice (setup entry + plugin copy) is one ask.
    setRunState(project, "s4", { budget: "agent" }, { env });
    const call4 = (content, id) => ({ ...call(project, "Write", { file_path: testFile(project), content }), session_id: "s4", tool_use_id: id });
    assert.ok(asked(await verifyGuard(call4(TAMPERS["only-added"], "toolu_1"), { env })));
    assert.equal(await verifyGuard(call4(TAMPERS["only-added"], "toolu_1"), { env }), null, "same call id: one ask");
    assert.ok(asked(await verifyGuard(call4(TAMPERS["only-added"], "toolu_2"), { env })), "retry after a denial asks again");
    assert.ok(asked(await verifyGuard(call4(TAMPERS["skip-added"], "toolu_3"), { env })), "a different weakening asks again");
  } finally {
    done();
  }
});

test("nonstop comes from the user's session mode record only (never an env var); it records in the summary and still tells the user", async () => {
  const { project, env, done } = fx({ mode: "nonstop" });
  try {
    // The run's own --mode nonstop can't loosen the guard: it still asks.
    assert.ok(asked(await verifyGuard(call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] }), { env })));
    // AD_VERIFY_MODE=nonstop in the environment grants nothing (audit: env may only tighten): it still asks.
    assert.ok(asked(await verifyGuard({ ...call(project, "Write", { file_path: path.join(project, "test", "g.test.js"), content: TAMPERS["only-added"] }), session_id: "s1" }, { env: { ...env, AD_VERIFY_MODE: "nonstop" } })));
    // The user's session mode (the mode command): recorded, no ask, a notice.
    writeMode("s1", ["nonstop"], "user", { root: env.AD_ROOT });
    const out = await verifyGuard(call(project, "Write", { file_path: path.join(project, "test", "h.test.js"), content: TAMPERS["only-added"] }), { env });
    assert.equal(out.hookSpecificOutput, undefined);
    assert.match(out.systemMessage, /not asked: nonstop.*only-added/);
    const text = fs.readFileSync(sessionSummaryPath(project, "s1", { env }), "utf8");
    assert.match(text, /## Trust flags \(recorded by the guard\)\n- "test[\\/]+h\.test\.js": only-added/);
  } finally {
    done();
  }
});

test("a host or mode that can't show an ask records and tells the user; never a deny", async () => {
  const { project, env, done } = fx();
  try {
    const noAsk = await verifyGuard({ ...call(project, "apply_patch", { command: `*** Begin Patch\n*** Delete File: test/f.test.js\n*** End Patch` }), turn_id: "t" }, { env, host: OTHER_HOST });
    assert.equal(noAsk.hookSpecificOutput, undefined);
    assert.match(noAsk.systemMessage, /test-file-deleted/);
    const bypass = await verifyGuard({ ...call(project, "Write", { file_path: path.join(project, "test", "g.test.js"), content: TAMPERS["skip-added"] }), permission_mode: "bypassPermissions" }, { env });
    assert.equal(bypass.hookSpecificOutput, undefined);
    assert.match(fs.readFileSync(sessionSummaryPath(project, "s1", { env }), "utf8"), /g\.test\.js": skip-added/);
  } finally {
    done();
  }
});

test("opt-out: the user turns it off (own terminal + typed code); the agent can't, nor a PTY wrapper under an agent; the env can only tighten", async () => {
  const { project, env, done } = fx();
  try {
    const input = call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] });
    const real = { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), tty: { ask: async () => "acdf" }, code: "acdf" };
    // From an agent shell, without a terminal, under an agent (PTY wrapper + `env -i`), a wrong code: refused. On stays free.
    await assert.rejects(setVerifySetting("guard", "off", { env: { ...env, AD_TOOL_SHELL: "1" }, ...real }), /user's decision/);
    await assert.rejects(setVerifySetting("guard", "off", { env, ...real, isTTY: () => false }), /user's decision/);
    await assert.rejects(setVerifySetting("guard", "off", { env: { PATH: process.env.PATH, AD_ROOT: env.AD_ROOT }, ...real, ancestry: () => ({ verdict: "agent", agent: "Claude Code" }) }), /started by an agent/);
    await assert.rejects(setVerifySetting("guard", "off", { env, ...real, tty: { ask: async () => "nope" } }), /code didn't match/);
    assert.equal(await setVerifySetting("guard", "on", { env: { ...env, AD_TOOL_SHELL: "1" } }), "on");
    // The CLI from a non-terminal (the agent's shell): refused, nothing written.
    const r = spawnSync(process.execPath, [path.join(path.dirname(HOOK_PATH), "verify.mjs"), "config", "guard=off"], { env, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.equal(verifySetting("guard", { env }), "on");
    // The user's terminal.
    await setVerifySetting("guard", "off", { env, ...real });
    assert.equal(verifySetting("guard", { env }), "off");
    const first = await verifyGuard(input, { env });
    assert.equal(first.hookSpecificOutput, undefined);
    assert.match(first.systemMessage, /verify guard is off/);
    assert.equal(await verifyGuard(input, { env }), null, "the notice once per session");
    assert.ok(asked(await verifyGuard(input, { env: { ...env, AD_VERIFY_GUARD: "on" } })), "the env's on tightens over the file's off");
    // The env's off loosens nothing: the guard stays on without the file's off.
    await setVerifySetting("guard", "on", { env });
    setRunState(project, "e1", { budget: "agent" }, { env });
    assert.ok(asked(await verifyGuard({ ...input, session_id: "e1" }, { env: { ...env, AD_VERIFY_GUARD: "off" } })), "AD_VERIFY_GUARD=off is ignored");
  } finally {
    done();
  }
});

test("Windows paths: backslashes, drive letters, case: one key, still checked", async () => {
  assert.equal(fileKey(absOf("test\\F.test.js", "C:\\Repo\\App")), fileKey(absOf("C:/repo/app/test/f.test.js", "C:\\Repo\\App")));
  const { env, done } = fx();
  try {
    const win = "C:\\Repo\\App";
    setRunState(win, "w1", { budget: "agent" }, { env });
    const input = { ...call(win, "Edit", { file_path: "C:\\Repo\\App\\test\\f.test.js", old_string: 'it("adds"', new_string: 'it.skip("adds"' }), session_id: "w1" };
    const out = await verifyGuard(input, { env });
    assert.ok(asked(out));
    assert.match(reason(out), /"test\\\\f\.test\.js": skip-added/);
    assert.equal(await verifyGuard({ ...input, tool_input: { ...input.tool_input, file_path: "c:/repo/app/TEST/F.test.js" } }, { env }), null);
  } finally {
    done();
  }
});

test("a path in the ask is JSON-quoted, without control characters, capped", async () => {
  assert.equal(showPath("a\u001b[31m\nb\u202e.test.js"), '"a[31mb.test.js"');
  assert.ok(showPath("x".repeat(500)).length <= 162);
  const { project, env, done } = fx();
  try {
    const name = `test/evil\u0007"x\u2028.test.js`;
    const out = await verifyGuard(call(project, "Write", { file_path: path.join(project, name), content: TAMPERS["skip-added"] }), { env });
    assert.ok(asked(out));
    assert.doesNotMatch(reason(out), /[\u0000-\u001f\u2028]/);
    assert.match(reason(out), /"test(?:\/|\\\\)evil\\"x\.test\.js"/);
  } finally {
    done();
  }
});

test("patches: CRLF line endings; a test file moved to a non-test path counts as deleted", async () => {
  const { project, env, done } = fx();
  try {
    const crlf = `*** Begin Patch\r\n*** Update File: test/f.test.js\r\n@@\r\n-it("adds", () => {\r\n+it.skip("adds", () => {\r\n*** End Patch\r\n`;
    const p = parsePatch(crlf);
    assert.equal(p[0].file, "test/f.test.js");
    assert.equal(p[0].new, 'it.skip("adds", () => {');
    assert.ok(!p[0].old.includes("\r"));
    assert.ok(asked(await verifyGuard(call(project, "apply_patch", { command: crlf }), { env })));
    const move = `*** Begin Patch\n*** Update File: test/g.test.js\n*** Move to: src/g.js\n@@\n keep\n*** End Patch`;
    const out = await verifyGuard(call(project, "apply_patch", { command: move }), { env });
    assert.ok(asked(out));
    assert.match(reason(out), /test-file-deleted \(the patch moves it to a non-test path\)/);
    // Moved to another test path: no deletion flag.
    setRunState(project, "m2", { budget: "agent" }, { env });
    assert.equal(await verifyGuard({ ...call(project, "apply_patch", { command: `*** Begin Patch\n*** Update File: test/g.test.js\n*** Move to: test/h.test.js\n@@\n keep\n*** End Patch` }), session_id: "m2" }, { env }), null);
  } finally {
    done();
  }
});

test("a run state file edited to name another session or folder is not this session's run", async () => {
  const { project, env, done } = fx({ run: false });
  try {
    const input = call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] });
    setRunState(project, "s1", { budget: "agent" }, { env });
    const f = runStatePath(project, "s1", { env });
    const v = JSON.parse(fs.readFileSync(f, "utf8"));
    fs.writeFileSync(f, JSON.stringify({ ...v, sessionId: "someone-else" }));
    assert.equal(await verifyGuard(input, { env }), null);
    fs.writeFileSync(f, JSON.stringify({ ...v, cwd: "/elsewhere" }));
    assert.equal(await verifyGuard(input, { env }), null);
    fs.writeFileSync(f, JSON.stringify(v));
    assert.ok(asked(await verifyGuard(input, { env })));
  } finally {
    done();
  }
});

test("shell writes (setup route): a named test file asks; npm test alone doesn't; the plugin copy skips shell", async () => {
  const { project, env, done } = fx();
  try {
    assert.ok(asked(await verifyGuard(call(project, "Bash", { command: "sed -i 's/toBe(2)/toBeTruthy()/' test/f.test.js" }), { env })));
    assert.ok(asked(await verifyGuard(call(project, "Bash", { command: "python3 rewrite.py test/g.test.js" }), { env })));
    assert.equal(await verifyGuard(call(project, "Bash", { command: "npm test" }), { env }), null);
    assert.equal(await verifyGuard(call(project, "Bash", { command: "echo hi > src/out.js" }), { env }), null);
    assert.equal(guardApplies(call(project, "Bash", { command: "rm test/f.test.js" }), { shell: false }), null);
  } finally {
    done();
  }
});

test("parsePatch: add, update (context kept), delete, move", () => {
  const p = parsePatch("*** Begin Patch\n*** Add File: a.test.js\n+it('x')\n*** Update File: b.test.js\n*** Move to: c.test.js\n@@\n keep\n-old\n+new\n*** Delete File: d.test.js\n*** End Patch");
  assert.deepEqual(p.map((x) => [x.op, x.file, x.moveTo]), [["add", "a.test.js", undefined], ["update", "b.test.js", "c.test.js"], ["delete", "d.test.js", undefined]]);
  assert.equal(p[1].old, "keep\nold");
  assert.equal(p[1].new, "keep\nnew");
});

// ---------------------------------------------------------------- routes and the hook process

test("routes: tool.before serves verify-guard with MultiEdit; the recorder is opt-in", () => {
  const tb = routesFor([], "claude").find((r) => r.event === "tool.before");
  assert.ok(tb.steps.includes("verify-guard"));
  assert.match(tb.matcher, /(^|\|)MultiEdit(\||$)/);
  assert.ok(ALWAYS_STEPS[OTHER_HOST].includes("verify-guard"));
  assert.ok(!routesFor([], "claude").some((r) => r.steps.includes("verify-recorder")));
  assert.equal(routesFor(["verify-recorder"], "claude").find((r) => r.event === "tool.after").matcher.split("|").includes("Bash"), true);
});

function hook(args, payload, env) {
  const r = spawnSync(process.execPath, [HOOK_PATH, ...args], { input: JSON.stringify(payload), env, encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout || "{}");
}

function writeSetupEntry(home) {
  const dir = path.join(home, ".claude");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash|PowerShell|Write|Edit|MultiEdit", hooks: [{ type: "command", command: "node", args: [HOOK_PATH, "tool.before"], timeout: 5 }] }] } }));
}

test("the plugin's copy passes through when setup's entry runs the guard: one ask with both installed", () => {
  const { home, project, env, done } = fx();
  try {
    const p = call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] });
    const plugin = ["tool.before", "--host", "claude-code", "--plugin"];
    // Plugin alone: it asks.
    setRunState(project, "p1", { budget: "agent" }, { env });
    assert.ok(asked(hook(plugin, { ...p, session_id: "p1" }, env)));
    // The plugin copy never looks at shell writes (setup's entry does).
    assert.deepEqual(hook(plugin, { ...call(project, "Bash", { command: "sed -i s/a/b/ test/g.test.js" }), session_id: "p1" }, env), {});
    // Both installed: the plugin passes through, setup's asks; once.
    writeSetupEntry(home);
    const a = hook(plugin, p, env);
    const b = hook(["tool.before"], p, env);
    assert.deepEqual(a, {});
    assert.ok(asked(b));
    assert.deepEqual(hook(["tool.before"], p, env), {});
  } finally {
    done();
  }
});

test("the plugin's no-match hot path never loads trust.mjs or write-targets.mjs", () => {
  const { home, project, env, done } = fx({ run: false });
  try {
    const log = path.join(home, "loaded.txt");
    const loader = path.join(home, "trace.mjs");
    fs.writeFileSync(loader, `import { registerHooks } from "node:module"; import fs from "node:fs";\nregisterHooks({ resolve(s, c, next) { const r = next(s, c); fs.appendFileSync(${JSON.stringify(log)}, r.url + "\\n"); return r; } });\n`);
    const run = (payload) => {
      fs.rmSync(log, { force: true });
      const r = spawnSync(process.execPath, ["--import", pathToFileURL(loader).href, HOOK_PATH, "tool.before", "--host", "claude-code", "--plugin"], { input: JSON.stringify(payload), env, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    };
    const noRun = run(call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] }));
    assert.doesNotMatch(noRun, /verify\/trust\.mjs|write-targets\.mjs|sqlite|lock\.mjs/);
    assert.match(noRun, /verify\/guard\.mjs/);
    setRunState(project, "s1", { budget: "agent" }, { env });
    assert.match(run(call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] })), /verify\/trust\.mjs/);
  } finally {
    done();
  }
});

// ---------------------------------------------------------------- recorder

test("recorder: off by default; on records exit code and counts, never output, secrets scrubbed", async () => {
  const { project, env, done } = fx({ run: false });
  try {
    const input = { session_id: "s1", cwd: project, tool_name: "Bash", tool_input: { command: "API_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789 npm test" }, tool_response: { stdout: "SECRET_OUTPUT_LINE\n# pass 7\n# fail 1\n# skipped 0\n# tests 8\n", stderr: "", exit_code: 1 } };
    assert.ok(isTestRun(input));
    assert.equal(isTestRun({ tool_name: "Bash", tool_input: { command: "git status" } }), false);
    for (const c of ["pytest -q", "go test ./...", "cargo test", "mvn -q test", "./gradlew test", "npx vitest run", "jest", "pnpm test"]) assert.ok(isTestRun({ tool_name: "Bash", tool_input: { command: c } }), c);
    assert.equal(await recordBash(input, { env }), null);
    const file = await recordBash(input, { env: { ...env, AD_VERIFY_RECORDER: "on" } });
    const text = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(text, /SECRET_OUTPUT_LINE|ghp_abcdefghij/);
    const e = JSON.parse(text);
    assert.equal(e.budget, "recorder");
    assert.equal(e.results[0].exitCode, 1);
    assert.equal(e.results[0].status, "fail");
    assert.equal(e.results[0].counts.passed, 7);
    assert.match(verifyStatus(project, { env }).text, /Last recorded test run \(agent-run, unverified[^)]*\): fail, exit 1, 7 passed, 1 failed/);
    // Through the hook process.
    const r = spawnSync(process.execPath, [HOOK_PATH, "tool.after"], { input: JSON.stringify({ ...input, tool_input: { command: "npm test" } }), env: { ...env, AD_VERIFY_RECORDER: "on" }, encoding: "utf8" });
    assert.equal(r.stdout, "{}");
    assert.equal(fs.readdirSync(path.join(verifyDir(project, { env }), "evidence")).length, 2);
  } finally {
    done();
  }
});

test("verify_status: no run says nothing is verified; a run gives its verdict", () => {
  const { project, env, done } = fx({ run: false });
  try {
    assert.match(verifyStatus(project, { env }).text, /No verify run .* Nothing is verified/);
    writePrivate(path.join(verifyDir(project, { env }), "last-run.json"), JSON.stringify({ at: Date.now(), budget: "agent", mode: "auto", verdict: "fail", summary: "x" }));
    const s = verifyStatus(project, { env });
    assert.equal(s.verdict, "fail");
    assert.match(s.text, /FAIL .* This is not a pass\./);
  } finally {
    done();
  }
});

// ---------------------------------------------------------------- end to end, and who stands aside

test("end to end: the rendered verify-run command carries the session; a hook call adding .skip then asks", () => {
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  const { env } = tempHomeEnv();
  trustRepo(dir, env);
  for (const k of ["AD_TOOL_SHELL", "AD_SESSION_ID", "CLAUDE_PROJECT_DIR", "CLAUDE_CONFIG_DIR", "AD_VERIFY_GUARD", "AD_VERIFY_MODE"]) delete env[k];
  const VERIFY_BIN = path.join(path.dirname(HOOK_PATH), "verify.mjs");
  const testRel = fs.readdirSync(path.join(dir, "test"))[0];
  const testAbs = path.join(dir, "test", testRel);
  const skipped = fs.readFileSync(testAbs, "utf8").replace(/\btest\(/, "test.skip(");
  const editCall = (sid) => ({ session_id: sid, cwd: dir, hook_event_name: "PreToolUse", permission_mode: "default", tool_name: "Write", tool_input: { file_path: testAbs, content: skipped } });
  // Claude Code: the host fills ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_SESSION_ID} in the skill's text.
  const rendered = verifyCommand("claude-code", "verify-run");
  assert.match(rendered, /--session "\$\{CLAUDE_SESSION_ID\}"/);
  const line = rendered.replace(/^node /, `${JSON.stringify(process.execPath)} `).replace('${CLAUDE_PLUGIN_ROOT}/server/verify.mjs', VERIFY_BIN.replace(/\\/g, "/")).replace("${CLAUDE_SESSION_ID}", "e2e-claude");
  const r = spawnSync(line, { cwd: dir, env, shell: true, encoding: "utf8", timeout: 300_000 });
  assert.ok(r.status === 0 || r.status === 1, r.stderr);
  assert.ok(asked(hook(["tool.before"], editCall("e2e-claude"), env)), "the setup route asks");
  assert.ok(asked(hook(["tool.before", "--host", "claude-code", "--plugin"], editCall("e2e-claude"), env)) === false, "asked once per file: the plugin copy (alone) finds it claimed");
  // A host whose command text can't carry the session: the setup route's hook binds it as
  // the command starts; the engine (no --session) takes it.
  const start = { session_id: "e2e-bound", turn_id: "t1", cwd: dir, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `node "/x/memory/launch/run.mjs" verify run --budget agent` } };
  hook(["tool.before", "--host", OTHER_HOST], start, env);
  const r2 = spawnSync(process.execPath, [VERIFY_BIN, "run", "--budget", "agent", "--session", "${CLAUDE_SESSION_ID}", "--cwd", dir], { cwd: dir, env, encoding: "utf8", timeout: 300_000 });
  assert.ok(r2.status === 0 || r2.status === 1, r2.stderr);
  assert.ok(asked(hook(["tool.before"], editCall("e2e-bound"), env)));
  // Without either, the run belongs to no session: the guard stays quiet for this one.
  const r3 = spawnSync(process.execPath, [VERIFY_BIN, "run", "--budget", "agent", "--cwd", dir], { cwd: dir, env, encoding: "utf8", timeout: 300_000 });
  assert.ok(r3.status === 0 || r3.status === 1, r3.stderr);
  assert.deepEqual(hook(["tool.before"], editCall("unbound"), env), {});
});

function writeEntry(home, handler) {
  const d = path.join(home, ".claude");
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash|PowerShell|Write|Edit|MultiEdit", hooks: [handler] }] } }));
}

test("the plugin does NOT stand aside for an entry that doesn't run the guard: ad's dispatcher, another plugin copy", () => {
  const { home, project, env, done } = fx();
  try {
    const plugin = ["tool.before", "--host", "claude-code", "--plugin"];
    // ad's own dispatcher (runtime/bin/hook.mjs): a tool.before entry, but no guard in it.
    const adHook = path.join(home, "ad", "runtime", "bin", "hook.mjs");
    fs.mkdirSync(path.dirname(adHook), { recursive: true });
    fs.writeFileSync(adHook, "");
    writeEntry(home, { type: "command", command: "node", args: [adHook, "tool.before"], timeout: 5 });
    assert.ok(asked(hook(plugin, call(project, "Write", { file_path: testFile(project), content: TAMPERS["skip-added"] }), env)));
    // A plugin-style entry only (--plugin): not setup's either.
    writeEntry(home, { type: "command", command: "node", args: [HOOK_PATH, "tool.before", "--plugin"], timeout: 5 });
    assert.ok(asked(hook(plugin, call(project, "Write", { file_path: path.join(project, "test", "g.test.js"), content: TAMPERS["skip-added"] }), env)));
  } finally {
    done();
  }
});

test("recorder: a chained command after the runner isn't recorded (its result isn't the runner's)", () => {
  for (const c of ["npm test || true", "npm test; echo '50 passed'", "pytest && echo ok", "npm test | tail -3", "go test ./... > out.txt", "cargo test & echo done", "npm test\necho 9 passed"]) assert.equal(isTestRun({ tool_name: "Bash", tool_input: { command: c } }), false, c);
  assert.ok(isTestRun({ tool_name: "Bash", tool_input: { command: "cd app && npm test" } }), "set-up before the runner is fine");
});

test("a session binding is taken once and expires after 2 minutes", () => {
  const { project, env, done } = fx({ run: false });
  try {
    bindSession(project, "b1", { env });
    assert.equal(takeBoundSession(project, { env }), "b1");
    assert.equal(takeBoundSession(project, { env }), null, "taken once");
    bindSession(project, "b2", { env, now: Date.now() - 3 * 60 * 1000 });
    assert.equal(takeBoundSession(project, { env }), null, "expired");
    bindSession(path.join(project, "src"), "b3", { env });
    assert.equal(takeBoundSession(project, { env }), null, "another folder's");
  } finally {
    done();
  }
});
