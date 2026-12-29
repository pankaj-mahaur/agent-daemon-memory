// packs-2 P0.1a: a real Stop whose every git call is slow still ends under the shared deadline (STOP_DEADLINE_MS from the process
// start) with valid JSON. Verify's Stop step is the one that runs git; its own 2.5 s deadline and the shared one cap it. The git
// is a stand-in on PATH that sleeps first (POSIX; Windows has no way to put a shell stand-in ahead of git.exe, and the Windows
// leg of the nightly run times the same Stop in test/hook-latency-verify.test.mjs).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { STOP_DEADLINE_MS } from "../src/hooks/step-table.mjs";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const posix = process.platform !== "win32";
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "stop-worst-")));
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

function world() {
  const project = path.join(home, "work", "app");
  fs.mkdirSync(project, { recursive: true });
  const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: project, windowsHide: true });
  g("init", "-q");
  fs.writeFileSync(path.join(project, "index.js"), "export {};\n");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  // Code changed in the working tree: the handoff draft has something to record, so it asks git. (An earlier hook made the ad root.)
  fs.mkdirSync(path.join(home, ".agent-daemon"), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(project, "a.js"), "export const a = 1;\n");
  const transcript = path.join(home, "transcript.jsonl");
  fs.writeFileSync(transcript, `${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "e1", name: "Edit", input: { file_path: path.join(project, "a.js") } }] } })}\n`);
  const bin = path.join(home, "slow-git");
  fs.mkdirSync(bin, { recursive: true });
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\nsleep 3\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
  return { project, transcript, bin };
}

const stopRun = (env, w, id) => {
  const t = Date.now();
  const r = spawnSync(process.execPath, [HOOK_PATH, "stop"], { env, cwd: w.project, input: JSON.stringify({ session_id: id, cwd: w.project, hook_event_name: "Stop", last_assistant_message: "Fixed it, all tests pass. Done.", transcript_path: w.transcript }), encoding: "utf8", timeout: 20_000 });
  return { ms: Date.now() - t, r };
};

test("stop-worst-case: every git call sleeps 3 s; the Stop ends under the shared deadline with valid JSON", { skip: !posix && "a git stand-in needs a POSIX shell" }, () => {
  const w = world();
  const env = outsideRunnerEnv({ home });
  const slow = { ...env, PATH: `${w.bin}${path.delimiter}${env.PATH}` };
  const fast = stopRun(env, w, "fast");
  assert.equal(fast.r.status, 0, fast.r.stderr);
  assert.deepEqual(JSON.parse(fast.r.stdout), {}, "a done claim over unverified code: nothing blocks, nothing is said");
  const { ms, r } = stopRun(slow, w, "slow");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotThrow(() => JSON.parse(r.stdout), r.stdout);
  assert.ok(ms < STOP_DEADLINE_MS, `ended in ${ms} ms, under ${STOP_DEADLINE_MS} ms (the host's limit is 5 s)`);
  assert.ok(ms >= 1500, `the slow git was really waited on (${ms} ms)`);
});
