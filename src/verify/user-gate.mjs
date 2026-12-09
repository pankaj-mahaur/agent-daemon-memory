// The user-only gate for verify decisions that loosen enforcement or trust a repo's commands.
//
// TODO(fix/security-self-protect): this is a LOCAL INTERFACE. The self-protect lane adds a shared
// user-only gate (with its agent-ancestor check) and a shared signing helper for the user-only
// switch files (verify/settings.json and the repo-trust file below). After it lands, `userOnlyGate`
// below delegates to the shared gate and `signedRead` / `signedWrite` sign and verify those files;
// nothing else in src/verify changes.
//
//   userOnlyGate({ env, isTTY, ancestors }) -> { ok: true } | { ok: false, text }
//   confirmUser({ what, ... })               the gate, then a typed code (like `protect off`)
//
// The gate refuses when: the shell is the agent's (AD_TOOL_SHELL=1), there is no terminal, or an
// ancestor process of this one is an agent host. A PTY wrapper plus `env -i` defeats the first two;
// the ancestor walk does not care about the environment.

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { confirmTypedCode } from "../memory/typed-code.mjs";

const realTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

// Process names of agent hosts and their runners (matched on the executable's base name).
const AGENT_NAMES = /^(claude|claude-code|codex|codex-cli|gemini|opencode|cursor-agent|aider|goose)(\.exe)?$/i;
// ...and on the command line of a generic runner (node, bun) started on one.
const AGENT_ARGV = /(@anthropic-ai[\\/]claude-code|[\\/]claude-code[\\/]|@openai[\\/]codex|[\\/]codex[\\/]bin|gemini-cli|opencode-ai)/i;

/** One process: { pid, ppid, name, args } or null. Linux reads /proc; macOS and the BSDs ask ps; Windows has none here. */
function readProc(pid, { platform, readFile, run }) {
  try {
    if (platform === "linux") {
      const stat = readFile(`/proc/${pid}/stat`);
      const close = stat.lastIndexOf(")");
      let args = "";
      try {
        args = readFile(`/proc/${pid}/cmdline`).split("\0").join(" ");
      } catch {}
      return { pid, ppid: Number(stat.slice(close + 2).split(" ")[1]), name: stat.slice(stat.indexOf("(") + 1, close), args };
    }
    if (platform === "win32") return null;
    const line = String(run("ps", ["-o", "ppid=,comm=,args=", "-p", String(pid)], { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] })).trim();
    const m = /^(\d+)\s+(\S+)\s*(.*)$/.exec(line);
    return m ? { pid, ppid: Number(m[1]), name: m[2].split("/").pop(), args: m[3] } : null;
  } catch {
    return null;
  }
}

/** This process's ancestors, parent first, up to init; best effort ([] when unreadable). */
export function processAncestors({ pid = process.pid, platform = process.platform, readFile = (f) => fs.readFileSync(f, "utf8"), run = execFileSync } = {}) {
  const out = [];
  const seen = new Set([pid]);
  let cur = readProc(pid, { platform, readFile, run });
  for (let i = 0; i < 40 && cur && cur.ppid > 1 && !seen.has(cur.ppid); i++) {
    seen.add(cur.ppid);
    cur = readProc(cur.ppid, { platform, readFile, run });
    if (cur) out.push(cur);
  }
  return out;
}

/** The first ancestor that is an agent host, or null. */
export function agentAncestor(list) {
  for (const a of list) {
    const base = String(a.name ?? "").split(/[\\/]/).pop();
    const first = String(a.args ?? "").split(" ")[0].split(/[\\/]/).pop();
    if (AGENT_NAMES.test(base) || AGENT_NAMES.test(first) || AGENT_ARGV.test(String(a.args ?? ""))) return a;
  }
  return null;
}

/** The shared gate's stand-in. `ancestors`: a list (tests) or a function returning one. */
export function userOnlyGate({ env = process.env, isTTY = realTTY, ancestors = processAncestors } = {}) {
  if (env.AD_TOOL_SHELL === "1") return { ok: false, text: "this runs in the agent's shell" };
  if (!isTTY()) return { ok: false, text: "this needs your own terminal" };
  const list = typeof ancestors === "function" ? ancestors() : ancestors;
  const hit = agentAncestor(list ?? []);
  if (hit) return { ok: false, text: `this terminal was started by an agent (${String(hit.name || hit.args).slice(0, 40)})` };
  return { ok: true };
}

/**
 * The gate, then the typed code. `what`: the change in the user's words. Seams for tests: isTTY,
 * ancestors, tty ({ ask }), code.
 * @returns {Promise<{ ok: true } | { ok: false, text: string }>}
 */
export async function confirmUser({ what, env = process.env, isTTY = realTTY, ancestors, tty, code } = {}) {
  const g = userOnlyGate({ env, isTTY, ...(ancestors !== undefined ? { ancestors } : {}) });
  if (!g.ok) return { ok: false, text: `${g.text}; nothing changed` };
  return confirmTypedCode({ what, tty, code, isTTY });
}
