// hook-doctor's ownHooks keeps only this package's entries: its own bin/hook.mjs however the
// path is spelled (an un-normalised path; drive-letter case on Windows and macOS), its
// launcher, its plugin. ad's dispatcher and older `ad hook …` entries are dropped.

import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { HOOK_PATH } from "../src/hooks/routes.mjs";
import { ownHooks } from "../src/hooks/hook-doctor.mjs";

const run = (script, event) => ({ type: "command", command: "node", args: [script, event], timeout: 5 });
const spelled = path.join(path.dirname(HOOK_PATH), "..", "bin", "hook.mjs");
const caseFold = process.platform === "win32" || process.platform === "darwin";

test("own entries kept, ad's dropped", () => {
  const hooks = {
    PreToolUse: [
      { matcher: "Bash", hooks: [run(spelled, "tool.before"), run("/opt/ad/runtime/bin/hook.mjs", "bash.guard"), { type: "command", command: "ad hook bash-pre" }] },
    ],
    SessionStart: [{ hooks: [run(caseFold ? HOOK_PATH.toUpperCase() : HOOK_PATH, "session.start")] }],
  };
  const own = ownHooks(hooks);
  assert.equal(own.PreToolUse.length, 1);
  assert.deepEqual(own.PreToolUse[0].hooks.map((h) => h.args?.[1]), ["tool.before"]);
  assert.equal(own.SessionStart[0].hooks.length, 1);
});
