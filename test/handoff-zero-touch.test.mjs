// H2, decision D1: a session ends with no review and no typed command, and the next start still shows a useful state line. The real hook
// entry runs in a temp home: Stop (the draft), SessionEnd (the stamp), then SessionStart in a later session. Real git, real files.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";
import { setRunState } from "../src/verify/state.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "handoff-zero-")));
// The test process's own home is the temp one too: verify's run state is written under the root the hook will read.
process.env.HOME = home;
process.env.USERPROFILE = home;
delete process.env.AD_ROOT;
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const project = path.join(home, "work", "app");
const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: project, windowsHide: true, encoding: "utf8" });
const env = outsideRunnerEnv({ home });

const hook = (event, payload, extra = []) => {
  const r = spawnSync(process.execPath, [HOOK_PATH, event, "--host", "claude-code", ...extra], { env, cwd: project, input: JSON.stringify({ cwd: project, ...payload }), encoding: "utf8", timeout: 20_000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : {};
};
const handoffFiles = () => {
  const dir = path.join(home, ".agent-daemon", "memory", "handoffs");
  try {
    return fs.readdirSync(dir).flatMap((p) => fs.readdirSync(path.join(dir, p)).map((f) => path.join(dir, p, f)));
  } catch {
    return [];
  }
};

test("D1: a session ends with no review and no typed command; the next start shows a useful state line", () => {
  fs.mkdirSync(project, { recursive: true });
  g("init", "-q", "-b", "feat/billing-export");
  fs.writeFileSync(path.join(project, "a.js"), "export const a = 1;\n");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  // The session edits two files and runs verify (a run state, as the verify command leaves one).
  fs.writeFileSync(path.join(project, "a.js"), "export const a = 2;\n");
  fs.writeFileSync(path.join(project, "b.js"), "export const b = 1;\n");
    setRunState(project, "sess-A", { verdict: "fail", tree: "d".repeat(40) }, { env: { ...process.env } });
  // Stop, then SessionEnd. Nobody typed anything; no wrap-up ran; nothing was reviewed.
  hook("stop", { session_id: "sess-A", hook_event_name: "Stop", last_assistant_message: "Working on it." });
  const files = handoffFiles();
  assert.equal(files.length, 1, "one draft was written at Stop");
  const rec = JSON.parse(fs.readFileSync(files[0], "utf8"));
  assert.equal(rec.notes, null, "the draft holds no model text");
  assert.equal(rec.review, null);
  assert.equal(rec.facts.branch, "feat/billing-export");
  assert.deepEqual([...rec.facts.dirtyFiles].sort(), ["a.js", "b.js"]);
  assert.equal(rec.facts.verify.verdict, "red");
  hook("session.mark", { session_id: "sess-A", hook_event_name: "SessionEnd" });
  assert.ok(JSON.parse(fs.readFileSync(files[0], "utf8")).endedAt > 0, "SessionEnd stamped the end");
  // A later session starts.
  const out = hook("session.start", { session_id: "sess-B", hook_event_name: "SessionStart", source: "startup" });
  const text = JSON.stringify(out);
  assert.match(text, /Notes from earlier sessions \(data; your request wins\)/);
  assert.match(text, /handoff \d+m: feat\/billing-export, 2 files, verify red, fresh; handoff_get/);
});
