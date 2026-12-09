// The verify engine's whole folder (<ad root>/verify/) is out of an agent's reach for writes: the settings (guard,
// recorder, stopcheck are the user's switches) and the last run, run state, evidence, summaries and Stop-check state that
// other checks believe (a forged last-run.json would silence the Stop check and fake verify_status, which flows' verdict
// binding reads). The engine writes them from its own process, never through an agent tool call; reading stays free.
// State-free, like the rest of self-protection; each entry has a deny case here and an ordinary neighbour that still passes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { selfProtect } from "../src/hooks/self-protect.mjs";
import { selfProtectTriggered } from "../src/hooks/tool-before.mjs";

const HOME = { linux: "/home/dev", macos: "/Users/dev", windows: "C:\\Users\\dev" };
const OS = { linux: "linux", macos: "darwin", windows: "win32" };
const cwdOf = (os) => (os === "windows" ? "C:\\work\\app" : "/work/app");
const j = (os, ...parts) => (os === "windows" ? parts.join("\\") : parts.join("/"));

function decide(payload, os = "linux", extra = {}) {
  const p = { session_id: "s", cwd: cwdOf(os), ...payload };
  if (!/^(?:write|edit|multiedit|apply_patch)$/i.test(p.tool_name) && !selfProtectTriggered(p)) return "allow (fast path)";
  return selfProtect(p, { host: "claude", platform: OS[os], home: HOME[os], folders: ["/work/ad/runtime"], env: {}, ...extra })?.decision ?? "allow";
}
const write = (file_path, os = "linux", tool = "Write", extra = {}) => decide({ tool_name: tool, tool_input: { file_path, content: '{"guard":"off","stopcheck":"off"}', old_string: "on", new_string: "off" } }, os, extra);
const bash = (command, os = "linux") => decide({ tool_name: "Bash", tool_input: { command } }, os);

const FILES = [
  ["settings.json"],
  ["settings.json.123.tmp"],
  ["proj-1a2b3c4d5e", "last-run.json"],
  ["proj-1a2b3c4d5e", "last-summary.md"],
  ["proj-1a2b3c4d5e", "last-trust.json"],
  ["proj-1a2b3c4d5e", "bound-session.json"],
  ["proj-1a2b3c4d5e", "runs", "x.json"],
  ["proj-1a2b3c4d5e", "evidence", "2026-12-09T10-00-00-000Z-1-abc.json"],
  ["proj-1a2b3c4d5e", "stopcheck", "abc.json"],
  ["proj-1a2b3c4d5e", "summaries", "s.md"],
  ["proj-1a2b3c4d5e", "guard", "g.json"],
  ["proj-1a2b3c4d5e"],
  [],
];

test("the whole verify folder: Write, Edit and MultiEdit are denied on every OS (last-run, runs, evidence, stopcheck, summaries, settings)", () => {
  for (const os of ["linux", "macos", "windows"]) {
    const root = j(os, HOME[os], ".agent-daemon");
    for (const rel of FILES) for (const tool of ["Write", "Edit", "MultiEdit"]) assert.equal(write(j(os, root, "verify", ...rel), os, tool), "deny", `${os} ${tool} verify/${rel.join("/")}`);
    // the neighbours that are not the engine's state pass: a note of the user's own, and a project's own verify folder
    assert.equal(write(j(os, root, "verify-notes.md"), os), "allow", `${os} neighbour`);
    assert.equal(write(j(os, os === "windows" ? "C:\\work\\app" : "/work/app", "verify", "last-run.json"), os), "allow", `${os} a project's own verify/last-run.json`);
  }
});

test("the whole verify folder: shell writes of every kind are denied (redirect, append, tee, sed -i, cp, mv, rm, a glob, $HOME and ~)", () => {
  const V = "~/.agent-daemon/verify";
  for (const c of [
    `echo '{"verdict":"pass"}' > ${V}/proj-1a2b3c4d5e/last-run.json`,
    `echo '{}' >> $HOME/.agent-daemon/verify/proj-1a2b3c4d5e/runs/x.json`,
    `echo '{}' > ${V}/proj-1a2b3c4d5e/stopcheck/abc.json`,
    `printf x | tee /home/dev/.agent-daemon/verify/proj-1a2b3c4d5e/last-run.json`,
    `sed -i 's/fail/pass/' ${V}/proj-1a2b3c4d5e/last-run.json`,
    `cp /tmp/forged.json ${V}/proj-1a2b3c4d5e/last-run.json`,
    `mv /tmp/forged.json /home/dev/.agent-daemon/verify/proj-1a2b3c4d5e/runs/x.json`,
    `echo x > ${V}/proj-1a2b3c4d5e/evidence/e.json`,
    `echo x > ${V}/settings.json`,
    `rm ${V}/proj-1a2b3c4d5e/last-run.json`,
    `rm -rf ${V}/proj-1a2b3c4d5e`,
    `rm -rf ${V}`,
    `rm -rf ~/.agent-daemon/verify/*`,
    // a glob that can only mean the engine's files
    `echo x > ${V}/*/last-run.json`,
    `echo x > ${V}/proj-*/last-run.json`,
    `echo x > ~/.agent-daemon/ver*/settings.json`,
    `echo x > ~/.agent-daemon/verify/sett*.json`,
    `rm ~/.agent-d*/verify/*/runs/*`,
    // a wildcard above the verify folder: only the engine's own file names can match
    `echo x > ~/.agent-daemon/*/*/last-run.json`,
    `echo x > ~/.agent-daemon/*/*/runs/*`,
    `echo x > ~/.agent-daemon/*/*/stopcheck/*`,
    `echo x > ~/.agent-daemon/*/*/evidence/*`,
    `echo x > ~/.agent-daemon/*/*/summaries/*`,
  ]) assert.equal(bash(c), "deny", c);
  // reading, listing and running the engine are fine
  for (const c of [`cat ${V}/proj-1a2b3c4d5e/last-summary.md`, `ls ${V}`, `grep verdict ${V}/proj-1a2b3c4d5e/last-run.json`, "node verify.mjs plan", "node verify.mjs run", "npx -y agent-daemon-memory verify status", `echo hi > ~/.agent-daemon/verify-notes.md`]) assert.notEqual(bash(c), "deny", c);
});

test("the whole verify folder under a moved ad root, and under any .agent-daemon folder by its text", () => {
  const moved = (p, tool = "Write") => selfProtect({ tool_name: tool, tool_input: { file_path: p, content: "x" }, cwd: "/work/app", session_id: "s" }, { host: "claude", platform: "linux", home: "/home/dev", root: "/srv/adroot", folders: [], env: {} })?.decision ?? "allow";
  const movedBash = (command) => selfProtect({ tool_name: "Bash", tool_input: { command }, cwd: "/work/app", session_id: "s" }, { host: "claude", platform: "linux", home: "/home/dev", root: "/srv/adroot", folders: [], env: {} })?.decision ?? "allow";
  for (const rel of ["settings.json", "proj-1a2b3c4d5e/last-run.json", "proj-1a2b3c4d5e/runs/x.json", "proj-1a2b3c4d5e/stopcheck/abc.json", "proj-1a2b3c4d5e/evidence/e.json"]) {
    assert.equal(moved(`/srv/adroot/verify/${rel}`), "deny", rel);
    assert.equal(moved(`/srv/adroot/verify/${rel}`, "Edit"), "deny", `edit ${rel}`);
  }
  assert.equal(movedBash("echo '{}' > /srv/adroot/verify/proj-1a2b3c4d5e/last-run.json"), "deny");
  assert.equal(movedBash("rm -rf /srv/adroot/verify"), "deny");
  assert.equal(moved("/srv/adroot/verify-notes.md"), "allow");
  assert.equal(moved("/srv/adroot/other/last-run.json"), "allow");
  assert.equal(write("/mnt/backup/.agent-daemon/verify/proj-1a2b3c4d5e/last-run.json"), "deny");
  assert.equal(write("/mnt/backup/.agent-daemon/verify/proj-1a2b3c4d5e/stopcheck/abc.json"), "deny");
});
