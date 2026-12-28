// npx on Linux: npm overwrites its own command line with a title, so the walk above `protect off` and the other dialog
// commands has to tell npm's runner from a program that only calls itself npm. Pure functions, no stand-ins: it runs in any shell.

import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyChain, linuxNode, processChain } from "../src/memory/ancestry.mjs";
import { trustedDisplayEnv } from "../src/memory/dialog-code.mjs";

test("Linux: npm titles itself \"npm exec …\"; npx under a real terminal gets the dialog, never a pass, and the title alone gets nothing", () => {
  const NPM_ENV = "HOME=/home/sam\0npm_command=exec\0npm_execpath=/usr/lib/node_modules/npm/bin/npm-cli.js\0";
  // ad <- sh <- npm (titled) <- bash <- the terminal; what differs per case overrides a process.
  const walk = (over = {}) => {
    const procs = {
      9: { exe: "/usr/bin/node", cmd: "node\0/x/.bin/agent-daemon-memory\0protect\0off\0", env: NPM_ENV, ppid: 8, started: 90_000 },
      8: { exe: "/usr/bin/dash", cmd: "sh\0-c\0agent-daemon-memory protect off\0", env: NPM_ENV, ppid: 7, started: 80_000 },
      7: { exe: "/home/sam/.local/node/bin/node", cmd: "npm exec agent-daemon-memory protect off\0\0\0", env: "HOME=/home/sam\0", ppid: 6, started: 70_000 },
      6: { exe: "/usr/bin/bash", cmd: "bash\0", env: "HOME=/home/sam\0", ppid: 5, started: 60_000 },
      5: { exe: "/usr/bin/foot", cmd: "foot\0", env: "WAYLAND_DISPLAY=wayland-1\0", ppid: 1, started: 50_000 },
      1: { exe: "/usr/lib/systemd/systemd", cmd: "init\0", ppid: 0, started: 1 },
    };
    for (const [pid, o] of Object.entries(over)) procs[pid] = { ...procs[pid], ...o };
    const read = (f) => {
      const [, pid, what] = /^\/proc\/(\d+)\/(\w+)$/.exec(f);
      const q = procs[pid];
      if (what === "stat") return `${pid} (x) S ${q.ppid} ${"0 ".repeat(17)}${q.started} 0 0`;
      if (what === "cmdline") return q.cmd;
      if (q.env === undefined) throw new Error("EACCES");
      return q.env;
    };
    const stat = (f) => ({ uid: f.startsWith("/home") ? 1000 : 0, mode: 0o755 });
    const found = classifyChain(processChain({ pid: 9, platform: "linux", linux: (pid) => linuxNode(pid, { read, stat, link: (f) => procs[f.split("/")[2]].exe }) }));
    return { ...found, display: trustedDisplayEnv(found, { read }) };
  };
  const npx = { verdict: "unknown", why: "npm, known only by its title", display: { WAYLAND_DISPLAY: "wayland-1" } };
  assert.deepEqual(walk(), npx, "the dialog can show, and it is never a terminal verdict (a review would need no code)");
  assert.deepEqual(walk({ 5: { exe: "/usr/bin/zed-editor" } }), npx, "an editor's terminal too");
  // Without npm between, the same terminal is a pass as before.
  assert.deepEqual(walk({ 9: { ppid: 6 } }), { verdict: "terminal", root: "foot", display: { WAYLAND_DISPLAY: "wayland-1" } });
  // Only the name: what it started has none of npm's variables, or it is itself a program npx started.
  const refused = { verdict: "unknown", why: "host node", display: null };
  assert.deepEqual(walk({ 8: { env: "HOME=/home/sam\0" } }), refused, "a title alone");
  assert.deepEqual(walk({ 7: { env: NPM_ENV } }), refused, "a program under npx that takes npm's title");
  assert.deepEqual(walk({ 7: { env: undefined } }), refused, "an environment that can't be read");
  assert.deepEqual(walk({ 7: { cmd: "npmish agent\0" } }), refused, "another name");
  assert.deepEqual(walk({ 7: { exe: "/home/sam/bin/other" } }), { ...refused, why: "host other" }, "not node");
  // What is above npm still decides.
  assert.deepEqual(walk({ 6: { exe: "/usr/bin/claude" } }), { verdict: "agent", agent: "claude", display: null });
  assert.deepEqual(walk({ 7: { cmd: "npm exec @anthropic-ai/claude-code\0" } }), { verdict: "agent", agent: "claude", display: null });
  assert.deepEqual(walk({ 6: { exe: "/usr/bin/node", cmd: "node\0other-agent.js\0" } }), refused, "an unknown node agent that runs npx");
  assert.deepEqual(walk({ 5: { exe: "/usr/bin/tmux" } }), { verdict: "unknown", why: "tmux", display: null });
  assert.deepEqual(walk({ 5: { exe: "/home/sam/.local/bin/foot" } }), { verdict: "unknown", why: "foot outside an install folder", display: null });
  assert.deepEqual(walk({ 5: { started: 59_000 }, 6: { started: 59_500 }, 9: { started: 70_900 }, 8: { started: 70_500 } }), { verdict: "unknown", why: "fresh-detached-terminal", display: null }, "a terminal just opened by a program");
});
