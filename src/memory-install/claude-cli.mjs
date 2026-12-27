// Claude Code's entry goes through its own CLI (P5.3): Claude Code rewrites
// ~/.claude.json while it runs, so ad never edits that file. `claude` starts by
// full path without a shell (safe-spawn.mjs: a native claude.exe, or the script
// behind an npm .cmd shim run by node). `claude mcp get` and `list` start the
// server to check it, which the server handles (it exits when stdin ends).
//
//   claudeAdd(resolved, entry) / claudeRemove(resolved) / claudeGet(resolved)
//   → {code, out}; get → {present, otherScope, error?, out}
//
// `get` reports whichever scope wins from the folder it runs in (local, project,
// user), so it runs from a neutral folder and only a "Scope: User" entry counts
// as ad's; another scope's entry is the user's own and never touched.

import os from "node:os";
import { spawnResolved } from "../safe-spawn.mjs";
import { SERVER_NAME } from "./hosts.mjs";

/** `claude <args>` without a shell, from a neutral folder → {code, out} (stdout and stderr together). */
export function runClaude(resolved, args, { env = process.env, timeoutMs = 60_000, killGraceMs = 3000 } = {}) {
  return new Promise((resolve) => {
    let out = "";
    let child;
    try {
      child = spawnResolved(resolved, args, { env, cwd: os.tmpdir(), stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ code: -1, out: e.message });
      return;
    }
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    let killer;
    // A claude that ignores SIGTERM (or a grandchild holding the pipes open) must not hang the installer:
    // SIGTERM, then SIGKILL after a grace period, and the call resolves at the timeout either way.
    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {}
      killer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {}
      }, killGraceMs);
      killer.unref?.();
      finish({ code: -1, out, timedOut: true });
    }, timeoutMs);
    child.stdout.on("data", (c) => (out += c));
    child.stderr.on("data", (c) => (out += c));
    child.on("error", (e) => finish({ code: -1, out: out + e.message }));
    child.on("close", (code) => {
      clearTimeout(killer); // it exited: no SIGKILL needed
      finish({ code: code ?? -1, out });
    });
  });
}

/** The argv for `claude mcp add` (exported for the snippet ad prints and for tests). */
export function claudeAddArgs(entry) {
  const env = Object.entries(entry.env ?? {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  // --transport between the -e pairs and the name: -e takes several values.
  return ["mcp", "add", ...env, "--transport", "stdio", "--scope", "user", SERVER_NAME, "--", entry.command, ...entry.args];
}

export const claudeAdd = (resolved, entry, opts) => runClaude(resolved, claudeAddArgs(entry), opts);
export const claudeRemove = (resolved, opts) => runClaude(resolved, ["mcp", "remove", "--scope", "user", SERVER_NAME], opts);

/**
 * Whether Claude Code has a user-scope entry (naming `needle`, our server file, when given).
 * A non-zero exit that doesn't say "not found" is an error, never "absent".
 */
export async function claudeGet(resolved, needle, opts) {
  const r = await runClaude(resolved, ["mcp", "get", SERVER_NAME], opts);
  if (r.code !== 0) {
    if (/no mcp server|not found/i.test(r.out)) return { ...r, present: false };
    return { ...r, present: false, error: `couldn't read Claude Code's MCP servers (claude mcp get: ${r.out.trim().split("\n").pop() || `exit ${r.code}`})` };
  }
  const scope = /Scope:\s*(\w+)/i.exec(r.out)?.[1]?.toLowerCase() ?? null;
  const norm = (s) => String(s).replace(/\\\\/g, "\\").toLowerCase();
  const user = scope === "user";
  return { ...r, present: user && (!needle || norm(r.out).includes(norm(needle))), otherScope: !user ? scope ?? "unknown" : null };
}

/** The args `claude mcp get` shows for the entry (split at spaces: enough to read a flag), or null when it shows none. */
export const claudeShownArgs = (out) => /^[ \t]*Args:[ \t]*(\S.*)$/m.exec(out)?.[1].trim().split(/\s+/) ?? null;

/** The line a user can run by hand. */
export function claudeSnippet(entry) {
  const q = (s) => (/^[\w./:=@\\-]+$/.test(s) ? s : `"${String(s).replace(/"/g, '\\"')}"`);
  return `claude ${claudeAddArgs(entry).map(q).join(" ")}`;
}
