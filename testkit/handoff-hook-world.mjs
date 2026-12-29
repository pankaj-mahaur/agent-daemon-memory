// A temp home with a real repository whose code changed and a transcript that edited it, for tests that run the real hook entry: the same
// world test/stop-worst-case.test.mjs uses (the handoff draft asks git), plus a slow-git stand-in.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { outsideRunnerEnv } from "./child-env.mjs";

export function hookWorld(prefix = "handoff-hook-") {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const project = path.join(home, "work", "app");
  fs.mkdirSync(project, { recursive: true });
  // The store refuses to write where there is no ad root yet; in a real session an earlier hook (session start) made it.
  fs.mkdirSync(path.join(home, ".agent-daemon"), { mode: 0o700 });
  const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: project, windowsHide: true });
  g("init", "-q", "-b", "feat/hook-world");
  fs.writeFileSync(path.join(project, "index.js"), "export {};\n");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  fs.writeFileSync(path.join(project, "a.js"), "export const a = 1;\n");
  const transcript = path.join(home, "transcript.jsonl");
  fs.writeFileSync(transcript, `${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "e1", name: "Edit", input: { file_path: path.join(project, "a.js") } }] } })}\n`);
  const bin = path.join(home, "slow-git");
  fs.mkdirSync(bin, { recursive: true });
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\nsleep 3\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
  const env = outsideRunnerEnv({ home });
  const slow = { ...env, PATH: `${bin}${path.delimiter}${env.PATH}` };
  const run = (event, payload, { env: e = env, host = "claude-code", extra = [] } = {}) => {
    const t = Date.now();
    const r = spawnSync(process.execPath, [HOOK_PATH, event, "--host", host, ...extra], { env: e, cwd: project, input: JSON.stringify({ cwd: project, ...payload }), encoding: "utf8", timeout: 25_000 });
    return { ms: Date.now() - t, r, out: r.stdout ? JSON.parse(r.stdout) : {} };
  };
  const handoffFiles = () => {
    const dir = path.join(home, ".agent-daemon", "memory", "handoffs");
    try {
      return fs.readdirSync(dir).flatMap((p) => fs.readdirSync(path.join(dir, p)).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, p, f)));
    } catch {
      return [];
    }
  };
  const stopPayload = (id) => ({ session_id: id, hook_event_name: "Stop", last_assistant_message: "Fixed it, all tests pass. Done.", transcript_path: transcript });
  return { home, project, transcript, env, slow, run, handoffFiles, stopPayload, cleanup: () => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}
