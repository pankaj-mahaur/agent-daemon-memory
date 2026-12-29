// Is a coding agent above this process? The user's own verbs (review, rules, `protect off`, `packs config`) refuse when one of
// the AGENTS below runs anywhere above, however many shells, terminals or renamed processes sit between: they are the user's,
// and an agent's shell gets one line and goes on. Anything else is the user's own terminal.
//
// One walk per command. Windows: one Windows PowerShell by absolute path, in a clean environment, using no cmdlets (a module
// on the caller's PSModulePath could answer for them): WMI through .NET, each field base64. Linux: /proc. macOS: /bin/ps for
// the chain and /usr/sbin/lsof for each executable (ps reports argv[0], which a process sets itself).
// A gate against accidents, not a sandbox: an agent that drives a real terminal of its own is outside it.

import { readFileSync, readlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { loaderWindowsDir, systemTool } from "../safe-spawn.mjs";

// The executable's name: no folder, no .exe, no login shell's leading "-" (-zsh).
const exe = (p) => path.basename(String(p?.name ?? "").replace(/\\/g, "/")).toLowerCase().replace(/\.exe$/, "").replace(/^-/, "");
const cmdOf = (p) => String(p?.cmd ?? "");

// Agent processes: [label, test]. Node-hosted agents are matched by their package path.
export const AGENTS = Object.freeze([
  ["claude", (p) => exe(p) === "claude" || /@anthropic-ai[\\/]claude-code|claude-code[\\/]cli\.js/i.test(cmdOf(p))],
  ["codex", (p) => exe(p) === "codex" || /@openai[\\/]codex/i.test(cmdOf(p))],
  ["gemini", (p) => exe(p) === "gemini" || /@google[\\/]gemini-cli/i.test(cmdOf(p))],
  ["copilot", (p) => exe(p) === "copilot" || /@github[\\/]copilot/i.test(cmdOf(p))],
  ["cursor-agent", (p) => exe(p) === "cursor-agent" || /[\\/]cursor-agent[\\/]/i.test(cmdOf(p))],
  ["opencode", (p) => exe(p) === "opencode" || /opencode-ai/i.test(cmdOf(p))],
]);

/** Classify a chain [self, parent, grandparent, …] of { name, cmd }. → { verdict: "agent", agent } | { verdict: "none" } */
export function classifyChain(chain) {
  for (let i = 1; i < chain.length; i++) {
    const agent = AGENTS.find(([, test]) => test(chain[i]));
    if (agent) return { verdict: "agent", agent: agent[0] };
  }
  return { verdict: "none" };
}

const MAX_DEPTH = 32;
const W = path.win32;

// Windows: one PowerShell, one WMI query per ancestor. Each row: pid, ppid, then name and command line base64-encoded, then the
// start time, tab-separated. The script names only a pid.
const WIN_WALK = (pid) => `
$b64 = { param($s) if ($null -eq $s) { '' } else { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$s)) } }
$p = ${Number(pid)}
for ($i = 0; $i -lt ${MAX_DEPTH}; $i++) {
  $q = $null
  foreach ($o in ([wmisearcher]"SELECT ProcessId,ParentProcessId,Name,CommandLine,CreationDate FROM Win32_Process WHERE ProcessId=$p").Get()) { $q = $o }
  if ($null -eq $q) { break }
  $created = [Management.ManagementDateTimeConverter]::ToDateTime($q.CreationDate).ToUniversalTime().ToString('o')
  [Console]::Out.WriteLine([string]$q.ProcessId + "\`t" + [string]$q.ParentProcessId + "\`t" + (& $b64 $q.Name) + "\`t" + (& $b64 $q.CommandLine) + "\`t" + $created)
  if ($q.ParentProcessId -eq 0) { break }
  $p = $q.ParentProcessId
}`;

/** The environment Windows PowerShell runs in for the review gate: nothing of the caller's. */
export function cleanWindowsEnv(windowsDir) {
  const sys = W.join(windowsDir, "System32");
  return { SystemRoot: windowsDir, windir: windowsDir, PATH: `${sys};${windowsDir}`, PSModulePath: W.join(sys, "WindowsPowerShell", "v1.0", "Modules"), TEMP: W.join(windowsDir, "Temp"), TMP: W.join(windowsDir, "Temp") };
}

/** Parse the Windows walk's rows into a chain. */
export function parseWindowsWalk(stdout) {
  const text = (s) => (s ? Buffer.from(s, "base64").toString("utf8") : "");
  return String(stdout).split(/\r?\n/).filter((l) => l.includes("\t")).map((line) => {
    const [pid, ppid, name, cmd, created] = line.split("\t");
    return { pid: Number(pid), ppid: Number(ppid), name: text(name), cmd: text(cmd), started: created ? Date.parse(created) : undefined };
  });
}

/** Linux: the executable from /proc/<pid>/exe (full name, never the 15-character comm); parent and start from stat. */
export function linuxNode(pid, { read = (f) => readFileSync(f, "utf8"), link = readlinkSync } = {}) {
  const procStat = read(`/proc/${pid}/stat`);
  const close = procStat.lastIndexOf(")");
  const comm = procStat.slice(procStat.indexOf("(") + 1, close);
  const fields = procStat.slice(close + 2).split(" ");
  const attempt = (fn) => {
    try {
      return fn();
    } catch {
      return ""; // another user's process (sshd, login), or one that ended between the reads
    }
  };
  const file = attempt(() => link(`/proc/${pid}/exe`)).replace(/ \(deleted\)$/, "");
  const cmd = attempt(() => read(`/proc/${pid}/cmdline`).split("\0").join(" ").trim());
  // fields[1] is the parent; fields[19] the start time in clock ticks since boot.
  return { pid, ppid: Number(fields[1]), name: file ? path.posix.basename(file) : comm, cmd, started: Number(fields[19]) };
}

/** `ps` elapsed time ([[dd-]hh:]mm:ss) in seconds. */
export function etimeSeconds(etime) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(String(etime ?? "").trim());
  if (!m) return 0;
  const [, d = 0, h = 0, min, s] = m;
  return ((Number(d) * 24 + Number(h)) * 60 + Number(min)) * 60 + Number(s);
}

/** macOS: the executable lsof reports for the process text (not argv[0]); null when unknown. */
function macExecutable(pid, run) {
  try {
    const first = run("/usr/sbin/lsof", ["-a", "-p", String(pid), "-d", "txt", "-Fn"]).split("\n").find((l) => l.startsWith("n"));
    return first ? first.slice(1) : null;
  } catch {
    return null;
  }
}

/** macOS and other POSIX systems: /bin/ps per ancestor; null when the process is gone. */
function psNode(pid, run) {
  let head;
  try {
    head = run("/bin/ps", ["-o", "ppid=,etime=,comm=", "-p", String(pid)]);
  } catch {
    return null; // ps exits 1 for a pid that no longer exists: the chain ends there
  }
  const m = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(head);
  if (!m) return null;
  return { pid, ppid: Number(m[1]), name: macExecutable(pid, run) ?? m[3], cmd: run("/bin/ps", ["-ww", "-o", "args=", "-p", String(pid)]).trim(), started: -etimeSeconds(m[2]) };
}

/**
 * The chain from `pid` upward: [self, parent, …]. It ends at a parent that started after its child (a reused pid: the real
 * parent is gone).
 * windowsDir: the Windows folder the loader used (never SystemRoot, which the caller's
 * environment sets); powershell: Windows PowerShell by absolute path under it.
 */
export function processChain({ timeoutMs = 15_000, pid = process.pid, platform = process.platform, spawn = spawnSync, windowsDir = platform === "win32" ? loaderWindowsDir() : null, powershell = () => systemTool("powershell.exe", { platform, env: { SystemRoot: windowsDir } }), linux = linuxNode } = {}) {
  const run = (cmd, args, env) => {
    const r = spawn(cmd, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true, ...(env ? { env } : {}) });
    if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}`);
    return r.stdout ?? "";
  };
  let chain = [];
  if (platform === "win32") {
    const exe = powershell();
    if (!exe || !windowsDir) throw new Error("Windows PowerShell isn't in the Windows folder");
    const script = Buffer.from(WIN_WALK(pid), "utf16le").toString("base64");
    chain = parseWindowsWalk(run(exe, ["-NoProfile", "-NonInteractive", "-EncodedCommand", script], cleanWindowsEnv(windowsDir)));
  } else {
    for (let p = pid, i = 0; p > 0 && i < MAX_DEPTH; i++) {
      let node = null;
      try {
        node = platform === "linux" ? linux(p) : psNode(p, run);
      } catch {
        // the process ended mid-walk: the chain stops there
      }
      if (!node) break;
      chain.push(node);
      if (node.ppid === p || node.ppid <= 0) break;
      p = node.ppid;
    }
  }
  // (macOS counts whole seconds of elapsed time read one after the other: a second either way is no reuse.)
  const slack = platform === "win32" || platform === "linux" ? 0 : 1;
  const reused = chain.findIndex((n, i) => i > 0 && n.started > chain[i - 1].started + slack);
  return reused < 0 ? chain : chain.slice(0, reused);
}

/** The gate's probe: the verdict for this process. A walk that fails names no agent. */
export function probeAncestry(opts) {
  try {
    return classifyChain(processChain(opts));
  } catch {
    return { verdict: "none", why: "probe-failed" };
  }
}
