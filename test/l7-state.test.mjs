// L7 P2b-1 (design D12c): writes to ad's state are stopped; reads pass; the rest of
// `.agent-daemon` stays writable. Shell text (redirects, positionals, option values, data
// positions, readers, git inside ad's root, sqlite3, interpreter code, deletes, links,
// recursive copies) and the file tools (Write, Edit, apply_patch), with paths spelled every
// way a shell or Windows spells them. Plus the parser's additions (redirects, assignments,
// pipes) and the fast path for writes.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-l7-state-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "CLAUDE_ENV_FILE"]) delete process.env[k];

const SP = await import("../src/hooks/self-protect.mjs");
const TB = await import("../src/hooks/tool-before.mjs");
const { commandsIn } = await import("../src/rules/shell.mjs");

const HOME = { linux: "/home/dev", windows: "C:\\Users\\dev", macos: "/Users/dev" };
const sp = (command, { platform = "linux", tool = "Bash", cwd, home, root, extra = {}, realpath } = {}) => {
  const os_ = platform === "win32" ? "windows" : platform === "darwin" ? "macos" : "linux";
  const h = home ?? HOME[os_];
  const input = { tool_name: tool, tool_input: typeof command === "string" ? { command, ...extra } : command, cwd: cwd ?? (os_ === "windows" ? "C:\\work\\app" : "/work/app"), session_id: "s" };
  return SP.selfProtect(input, { host: "claude", platform, home: h, root, env: {}, uid: 1000, realpath: realpath ?? ((p) => { throw new Error(`no ${p}`); }) })?.decision ?? "allow";
};
const check = (cases, opts) => {
  const wrong = [];
  for (const [want, c] of cases) {
    const got = sp(c, opts);
    if (got !== want) wrong.push(`${want}: ${JSON.stringify(c).slice(0, 110)} → ${got}`);
  }
  assert.deepEqual(wrong, []);
};

test("the parser gives each command its redirects, its own assignments and the command feeding it", () => {
  const f = commandsIn("X=1 Y=2 tee -a f >> g < h 2>&1; echo hi >&2; cat a | sqlite3 b.db");
  assert.deepEqual(f[0].redirects, [{ op: ">>", target: "g", write: true }, { op: "<", target: "h", write: false }]);
  assert.deepEqual(f[0].assigns, ["X=1", "Y=2"]);
  assert.deepEqual(f[1].redirects, []);
  assert.deepEqual(f[3].pipedFrom.argv, ["cat", "a"]);
  assert.deepEqual(commandsIn("echo x &> ~/a.log")[0].redirects, [{ op: "&>", target: "~/a.log", write: true }]);
  assert.deepEqual(commandsIn("Set-Content x > out.txt", { dialect: "powershell" })[0].redirects, [{ op: ">", target: "out.txt", write: true }]);
  assert.deepEqual(commandsIn("echo x > out.txt", { dialect: "cmd" })[0].redirects, [{ op: ">", target: "out.txt", write: true }]);
});
