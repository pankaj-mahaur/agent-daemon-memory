// `protect on|off|status` (memory/protect-cli.mjs) and the hook's side of it: one plain command, no dialog, no code. From an
// agent's shell `protect off` changes nothing and says to carry on. Old sealed switch files are not read.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { protectMain, writeOff } from "../src/memory/protect-cli.mjs";
import { readSwitch, switchPath } from "../src/hooks/delete-block-switch.mjs";

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-protect-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const home = path.join(TMP, `h${++n}`);
  const root = path.join(home, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { home, root };
};
const run = async (argv, o) => {
  const lines = [];
  return { code: await protectMain(argv, { out: (l) => lines.push(l), command: (v) => `ad ${v}`, ...o }), text: lines.join("\n") };
};

test("the switch: off only for a well-formed off record; missing, torn or an older version's file is on", () => {
  const { root } = fresh();
  assert.equal(readSwitch({ root }).off, false);
  fs.writeFileSync(path.join(root, "memory", "self-protect-off.json"), JSON.stringify({ v: 1, off: true, since: "2026-12-09T09:00:00.000Z", until: null, epoch: 0, mac: "x" }));
  assert.equal(readSwitch({ root }).off, false, "the old record is not read");
  for (const bad of ["", "{", "[]", "null", '{"off":"true"}', '{"off":false}']) {
    fs.writeFileSync(switchPath(root), bad);
    assert.equal(readSwitch({ root }).off, false, bad);
  }
  writeOff({ root, now: new Date("2026-12-28T10:00:00Z") });
  assert.deepEqual(readSwitch({ root }), { off: true, since: "2026-12-28T10:00:00.000Z" });
});

test("status and on work from any shell; off from an agent's shell changes nothing and says to carry on", async () => {
  const { root } = fresh();
  const agent = { root, env: { AD_TOOL_SHELL: "1" } };
  assert.match((await run([], agent)).text, /delete block: on/);
  const off = await run(["off"], agent);
  assert.equal(off.code, 1);
  assert.match(off.text, /the user's.*Nothing changed; carry on without it\.$/);
  assert.equal(off.text.split("\n").length, 1, "one line");
  assert.equal((await run(["off", "--yes"], agent)).code, 1, "--yes is no way around it");
  assert.equal(fs.existsSync(switchPath(root)), false);
  writeOff({ root });
  assert.match((await run(["status"], agent)).text, /delete block: off since/);
  assert.equal((await run(["on"], agent)).code, 0);
  assert.equal(readSwitch({ root }).off, false);
  assert.equal((await run(["on"], agent)).code, 0, "on twice");
  for (const bad of [["off", "--for", "1h"], ["maybe"], ["on", "x"]]) assert.match((await run(bad, agent)).text, /^usage:/, bad.join(" "));
});

test("the hook: a blocked delete is denied and counted without its text; switched off, it runs; an ordinary edit always runs", () => {
  const { home, root } = fresh();
  const HOOK = fileURLToPath(new URL("../bin/hook.mjs", import.meta.url));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ["AD_ROOT", "CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR", "NODE_TEST_CONTEXT"]) delete env[k];
  const hook = (command) => {
    const r = spawnSync(process.execPath, [HOOK, "tool.before"], { input: JSON.stringify({ session_id: "s", cwd: home, tool_name: "Bash", tool_input: { command }, permission_mode: "bypassPermissions" }), env, encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim() ? JSON.parse(r.stdout) : {};
  };
  // (Outside node's test runner a HOME that differs from the account's own is trusted only when it isn't inside the project.)
  const d = hook("rm -rf ~/.claude/projects secret-word").hookSpecificOutput;
  assert.equal(d?.permissionDecision, "deny");
  assert.match(d.permissionDecisionReason, /\.claude[\\/]projects/);
  assert.deepEqual(hook("rm -rf ~/.claude/projects/one"), {});
  assert.deepEqual(hook("jq . a.json > ~/.claude/settings.json"), {});
  const log = path.join(root, "hooks", "rule-events.jsonl");
  assert.match(fs.readFileSync(log, "utf8"), /"decision":"delete-block"/);
  assert.doesNotMatch(fs.readFileSync(log, "utf8"), /secret-word|rm -rf/);
  writeOff({ root });
  assert.deepEqual(hook("rm -rf ~/.claude/projects secret-word"), {});
});
