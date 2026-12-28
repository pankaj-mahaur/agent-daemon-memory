// L1 (MCP launch plan 02 §2.2, D38): is a coding agent above this process? Chains are fixtures in the shapes S-REVIEW-TTY saw
// (L0, Windows) plus the macOS and Linux shapes from the plan's terminal matrix.

import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyChain, cleanWindowsEnv, etimeSeconds, linuxNode, parseWindowsWalk, probeAncestry, processChain } from "../src/memory/ancestry.mjs";

const p = (name, extra = {}) => ({ name, cmd: extra.cmd ?? name, ...extra });
const SELF = p("node.exe", { cmd: "node ad review" });
// Windows PowerShell by absolute path, as the loader's Windows folder gives it (tests run on every OS).
const PS = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const NONE = { verdict: "none" };

test("an agent anywhere above refuses, whatever terminal or renamed process sits between", () => {
  const cases = [
    // S-REVIEW-TTY: the Claude desktop app's agent shells.
    [[SELF, p("bash.exe"), p("claude.exe"), p("claude.exe"), p("explorer.exe")], "claude"],
    // S-REVIEW-TTY: codex exec.
    [[SELF, p("pwsh.exe"), p("codex.exe"), p("node.exe", { cmd: "node C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js exec" })], "codex"],
    // The Claude Code CLI (node) inside Windows Terminal.
    [[SELF, p("bash.exe"), p("node.exe", { cmd: "node C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js" }), p("pwsh.exe"), p("WindowsTerminal.exe")], "claude"],
    // Review finding H1: a copied "WindowsTerminal.exe", or a real terminal, between the agent and review.
    [[SELF, p("WindowsTerminal.exe"), p("bash.exe"), p("claude.exe")], "claude"],
    [[SELF, p("sh"), p("script"), p("xterm"), p("bash"), p("claude")], "claude"],
    [[SELF, p("zsh"), p("node", { cmd: "node /usr/lib/node_modules/@google/gemini-cli/dist/index.js" }), p("zsh"), p("login"), p("Terminal")], "gemini"],
    [[SELF, p("bash"), p("copilot"), p("bash"), p("gnome-terminal-server")], "copilot"],
    [[SELF, p("bash"), p("node", { cmd: "node /home/sam/.local/share/cursor-agent/versions/2026.10/index.js" }), p("bash"), p("konsole")], "cursor-agent"],
    [[SELF, p("zsh"), p("opencode"), p("zsh"), p("login"), p("iTerm2")], "opencode"],
  ];
  for (const [chain, agent] of cases) assert.deepEqual(classifyChain(chain), { verdict: "agent", agent }, chain.map((x) => x.name).join(" ← "));
});

test("anything else is the user's own terminal: a terminal, an editor, tmux, ssh, an unknown app, npm between", () => {
  for (const chain of [
    [SELF, p("pwsh.exe"), p("WindowsTerminal.exe"), p("explorer.exe")],
    [SELF, p("zsh"), p("zed-editor")],
    [SELF, p("bash"), p("Code.exe")],
    [SELF, p("bash"), p("tmux: server"), p("systemd")],
    [SELF, p("bash"), p("sshd-session")],
    [SELF, p("node", { cmd: "npm exec agent-daemon-memory review" }), p("bash"), p("foot")],
    [SELF, p("some-new-app")],
    [SELF],
  ]) assert.deepEqual(classifyChain(chain), NONE, chain.map((x) => x.name).join(" ← "));
});

const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const winRow = (pid, ppid, name, cmd, created) => [pid, ppid, b64(name), b64(cmd), created].join("\t");

test("Windows: one PowerShell walk naming only the pid, no cmdlet, a clean environment", () => {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    calls.push([cmd, args, opts]);
    return { status: 0, stdout: [winRow(50, 40, "node.exe", "node ad review", "2026-11-01T10:00:02Z"), winRow(40, 30, "pwsh.exe", "pwsh", "2026-11-01T10:00:01Z"), winRow(30, 1, "claude.exe", "claude", "2026-11-01T09:00:00Z")].join("\r\n") };
  };
  const walk = () => processChain({ pid: 50, platform: "win32", spawn, windowsDir: "C:\\Windows", powershell: () => PS });
  assert.deepEqual(classifyChain(walk()), { verdict: "agent", agent: "claude" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], PS, "PowerShell by absolute path");
  const script = Buffer.from(calls[0][1].at(-1), "base64").toString("utf16le");
  assert.match(script, /\$p = 50\b/);
  assert.doesNotMatch(script, /Get-CimInstance|ConvertTo-Json|Add-Type|Import-Module|New-Object/, "no cmdlet a module could stand in for");
  assert.deepEqual(calls[0][2].env, cleanWindowsEnv("C:\\Windows"), "nothing of the caller's environment");
  // A name or command line with tabs, quotes or non-ASCII text survives the trip.
  assert.equal(parseWindowsWalk(winRow(7, 1, "x.exe", "node \"a\tb\" ü", "2026-11-01T09:00:00Z"))[0].cmd, "node \"a\tb\" ü");
  assert.throws(() => processChain({ pid: 50, platform: "win32", spawn, windowsDir: null, powershell: () => null }), /PowerShell/);
});

test("Linux: the full executable name from /proc/<pid>/exe; a parent that started later is a reused pid and ends the chain", () => {
  const files = {
    "/proc/9/stat": "9 (node) S 8 9 9 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 50000 0 0",
    "/proc/9/cmdline": "node\0ad\0review\0",
    "/proc/8/stat": "8 (we (ird) sh) S 7 8 8 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 40000 0 0",
    "/proc/8/cmdline": "bash\0",
    "/proc/7/stat": "7 (claude) S 1 7 7 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 100 0 0",
    "/proc/7/cmdline": "claude\0",
  };
  const links = { "/proc/9/exe": "/usr/bin/node", "/proc/8/exe": "/usr/bin/gnome-terminal-server (deleted)" };
  const io = { read: (f) => { if (!(f in files)) throw new Error("gone"); return files[f]; }, link: (f) => { if (!(f in links)) throw new Error("EACCES"); return links[f]; } };
  assert.equal(linuxNode(8, io).name, "gnome-terminal-server", "not the 15-character comm");
  assert.equal(linuxNode(7, io).name, "claude", "another user's process: its comm name");
  const walk = () => classifyChain(processChain({ pid: 9, platform: "linux", linux: (pid) => linuxNode(pid, io) }));
  assert.deepEqual(walk(), { verdict: "agent", agent: "claude" });
  files["/proc/8/stat"] = files["/proc/8/stat"].replace(" 40000 ", " 60000 ");
  assert.deepEqual(walk(), NONE);
});

test("ps elapsed times parse in every form", () => {
  assert.equal(etimeSeconds("05:06"), 306);
  assert.equal(etimeSeconds("12:05:06"), 43506);
  assert.equal(etimeSeconds("1-02:03:04"), 93784);
  assert.equal(etimeSeconds("garbage"), 0);
});

test("macOS: /bin/ps for the chain, lsof for each executable (never argv[0]); a younger parent ends the chain", () => {
  const table = {
    20: { head: "10 00:05 /usr/local/bin/node", args: "node ad review", exe: "/usr/local/bin/node" },
    10: { head: "5 00:02 -zsh", args: "-zsh", exe: "/bin/zsh" },
    5: { head: "1 1-00:00:00 Terminal", args: "Terminal", exe: "/opt/homebrew/bin/codex" },
  };
  const calls = [];
  const spawn = (cmd, args) => {
    calls.push(cmd);
    const row = table[Number(cmd === "/usr/sbin/lsof" ? args[2] : args.at(-1))];
    if (!row) return { status: 1, stdout: "" };
    if (cmd === "/usr/sbin/lsof") return { status: 0, stdout: `p${args[2]}\nftxt\nn${row.exe}\nftxt\nn/usr/lib/dyld\n` };
    return { status: 0, stdout: args.includes("args=") ? `${row.args}\n` : `${row.head}\n` };
  };
  const walk = () => classifyChain(processChain({ pid: 20, platform: "darwin", spawn }));
  assert.deepEqual(walk(), NONE, "zsh (2 s) is younger than node (5 s)");
  assert.ok(calls.every((c) => c === "/bin/ps" || c === "/usr/sbin/lsof"), "tools by absolute path, never PATH");
  table[10].head = "5 00:09 -zsh";
  assert.deepEqual(walk(), { verdict: "agent", agent: "codex" }, "argv[0] says Terminal, lsof says codex: the executable decides");
});

test("a walk that fails names no agent", () => {
  assert.equal(probeAncestry({ pid: 1, platform: "win32", windowsDir: null, powershell: () => null }).verdict, "none");
});
