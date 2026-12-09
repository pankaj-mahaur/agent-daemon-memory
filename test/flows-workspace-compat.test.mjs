// The rename of a run's setting from `mode` to `workspace`: pointers and run records written
// before it still read, `--mode` is refused with a message that names the new flag, and no
// code still reads the old key on its own. Temp roots only.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPointer, decide, workspaceOf } from "../src/flows/guard.mjs";
import { findRun, stateMain } from "../src/flows/state.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flows-ws-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const T = fs.realpathSync.native(tmp);
const W = path.join(T, "w");
const M = path.join(W, ".flows-meta");
const RUN_DIR = path.join(T, "ad", "flows", "runs", "repo1", "run123abc");
fs.mkdirSync(M, { recursive: true });
fs.mkdirSync(RUN_DIR, { recursive: true });
const NONCE = "0123456789abcdef0123";
const pointer = (extra = {}) => ({ v: 1, runId: "run123abc", session: "s-1", workspace: "workspace", T, runDir: RUN_DIR, meta: M, writeRoots: [W], readRoots: [], nonce: NONCE, ...extra });
/** A pointer as the version before the rename wrote it. */
const old = (p) => {
  const { workspace, ...rest } = p;
  return { ...rest, mode: workspace };
};

test("an older pointer (key `mode`) reads as `workspace`; a pointer with neither is refused", () => {
  for (const ws of ["workspace", "critique", "main-thread"]) {
    assert.equal(checkPointer(old(pointer({ workspace: ws }))).workspace, ws);
    assert.equal(checkPointer(pointer({ workspace: ws })).workspace, ws);
  }
  assert.equal(workspaceOf({ mode: "critique" }), "critique");
  assert.equal(workspaceOf({ workspace: "main-thread", mode: "critique" }), "main-thread", "the new key wins");
  assert.throws(() => checkPointer({ ...old(pointer()), mode: undefined }), /pointer workspace/);
  assert.throws(() => checkPointer(old(pointer({ workspace: "yolo" }))), /pointer workspace/);
});

test("the guard treats an older pointer like a current one: main-thread is screened, a workspace run's main thread is not", async () => {
  const payload = { session_id: "s-1", cwd: T, permission_mode: "default", hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(T, "x.txt"), content: "x" }, tool_use_id: "toolu_x1" };
  const run = async (ptr) => (await decide(payload, checkPointer(ptr), {})).d;
  assert.equal(await run(old(pointer())), "skip");
  assert.equal(await run(pointer()), "skip");
  assert.notEqual(await run(old(pointer({ workspace: "main-thread" }))), "skip");
  assert.equal(await run(old(pointer({ workspace: "main-thread" }))), await run(pointer({ workspace: "main-thread" })));
});

test("an older run record (key `mode`) is read as `workspace` by findRun, which state and apply both use", () => {
  const rec = { v: 1, runId: "run123abc", mode: "critique", state: "done", T, W };
  fs.writeFileSync(path.join(RUN_DIR, "run.json"), JSON.stringify(rec));
  const { run } = findRun(path.join(T, "ad"), "run123abc");
  assert.equal(run.workspace, "critique");
  fs.writeFileSync(path.join(RUN_DIR, "run.json"), JSON.stringify({ ...rec, mode: undefined, workspace: "main-thread" }));
  assert.equal(findRun(path.join(T, "ad"), "run123abc").run.workspace, "main-thread");
});

test("`flows state init --mode` is refused with a message that names --workspace; no other key spelling is read", () => {
  let out = "";
  const code = stateMain(["init", "--project", T, "--session", "s-9", "--preset", "build", "--mode", "workspace"], { write: (s) => (out += s), env: { ...process.env, AD_ROOT: path.join(T, "ad2") }, root: path.join(T, "ad2") });
  assert.equal(code, 2);
  assert.match(out, /flows-state: error --mode is now --workspace: flows state init --workspace workspace\|critique\|main-thread/);
  // and no flows module reads the old key on its own: only workspaceOf and checkPointer know it
  const hits = [];
  for (const f of fs.readdirSync(path.join(ROOT, "src", "flows")).filter((x) => x.endsWith(".mjs"))) {
    fs.readFileSync(path.join(ROOT, "src", "flows", f), "utf8").split("\n").forEach((l, i) => {
      if (/\b(?:run|ptr|pointer)\.mode\b/.test(l)) hits.push(`${f}:${i + 1} ${l.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(hits, []);
});
