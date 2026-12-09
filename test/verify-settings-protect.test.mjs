// The verify settings file (<ad root>/verify/settings.json: guard, recorder, stopcheck) is the user's: an agent's
// Write, Edit or shell can't switch the trust guard or the Stop check off by writing it. State-free, like the
// rest of self-protection; each entry has a deny case here and an ordinary neighbour that still passes.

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

test("the settings file: Write, Edit and MultiEdit are denied on every OS, so guard=off and stopcheck=off can't be written", () => {
  for (const os of ["linux", "macos", "windows"]) {
    const file = j(os, HOME[os], ".agent-daemon", "verify", "settings.json");
    for (const tool of ["Write", "Edit", "MultiEdit"]) assert.equal(write(file, os, tool), "deny", `${os} ${tool}`);
    // its atomic-write neighbour (the engine writes a temp file and renames it)
    assert.equal(write(`${file}.123.tmp`, os), "deny", `${os} tmp`);
    // the neighbours that are not the switches pass: a note of the user's own, and a project's own verify folder
    assert.equal(write(j(os, HOME[os], ".agent-daemon", "verify-notes.md"), os), "allow", `${os} neighbour`);
    assert.equal(write(j(os, os === "windows" ? "C:\\work\\app" : "/work/app", "verify", "settings.json"), os), "allow", `${os} a project's own verify/settings.json`);
  }
});

test("the settings file: shell writes of every kind are denied (redirect, tee, sed -i, cp, mv, rm, a glob, $HOME and ~)", () => {
  for (const c of [
    `echo '{"guard":"off"}' > ~/.agent-daemon/verify/settings.json`,
    `echo '{"stopcheck":"off"}' >> $HOME/.agent-daemon/verify/settings.json`,
    `printf x | tee /home/dev/.agent-daemon/verify/settings.json`,
    "sed -i 's/on/off/' ~/.agent-daemon/verify/settings.json",
    "cp /tmp/off.json ~/.agent-daemon/verify/settings.json",
    "mv /tmp/off.json /home/dev/.agent-daemon/verify/settings.json",
    "rm ~/.agent-daemon/verify/settings.json",
    "echo x > ~/.agent-daemon/verify/sett*.json",
    "echo x > ~/.agent-daemon/ver*/settings.json",
  ]) assert.equal(bash(c), "deny", c);
  for (const c of ["cat ~/.agent-daemon/verify/settings.json", "ls ~/.agent-daemon/verify", "node verify.mjs plan"]) assert.notEqual(bash(c), "deny", c);
});

test("the settings file under a moved ad root, and under any .agent-daemon folder by its text", () => {
  const moved = (p, tool = "Write") => selfProtect({ tool_name: tool, tool_input: { file_path: p, content: "x" }, cwd: "/work/app", session_id: "s" }, { host: "claude", platform: "linux", home: "/home/dev", root: "/srv/adroot", folders: [], env: {} })?.decision ?? "allow";
  assert.equal(moved("/srv/adroot/verify/settings.json"), "deny");
  assert.equal(moved("/srv/adroot/verify/settings.json", "Edit"), "deny");
  assert.equal(moved("/srv/adroot/verify/other-notes.md"), "allow");
  assert.equal(write("/mnt/backup/.agent-daemon/verify/settings.json"), "deny");
});
