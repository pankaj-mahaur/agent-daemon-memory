// Which session a plan belongs to (plugin-packs-2 plan, 4.1 "Session binding"; spike S4).
//
// The session id comes from the host, never from a tool argument:
//   Codex        every tool call carries `_meta.sessionId`
//   Claude Code  the MCP server's environment has CLAUDE_CODE_SESSION_ID, fixed when the server starts; if the server outlives a /clear or
//                a resume the value is stale, so the SessionStart hook leaves `state/packs/current-session/<project hash>.json`
//                ({session, source, at}) and a pointer from a `clear` or `resume` start newer than the server's start that names
//                another session wins, when the hook's parent process is the server's own parent (a plain startup, or a /clear, in a second
//                terminal does not move this server)
// With no id the tools refuse (plan_write) or fall back to the project's newest plan (plan_get). The typed commands' hook has the
// session in the payload (`session_id`).
//
// State files (small JSON, 0600, link-safe through packs/store.mjs), all under <ad root>/state/packs/:
//   current/<session hash>.json          {planId, project, at}   the session's plan
//   current-session/<project hash>.json  {session, source, at}   the newest session started in the project
//   snooze/<session hash>               "plan snooze": the nudge is off for this session (PL3 reads it)
// A reader treats anything unreadable as absent. Nothing here is authority: an approval is a user-seal record inside the plan itself.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readTextInside, writeTextInside } from "../store.mjs";

const MAX_STATE = 1024;
const STALE_SOURCES = Object.freeze(["clear", "resume"]);
const sha = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 32);
export const sessionHash = sha;
/** A usable session id: a non-empty string of printable characters, at most 128 long. */
export const validSession = (s) => typeof s === "string" && s.length > 0 && s.length <= 128 && !/[\p{Cc}\p{Cf}]/u.test(s);

const readJson = (root, dir, name) => {
  try {
    const r = readTextInside(root, ["state", "packs", dir], name, { maxBytes: MAX_STATE });
    if (!r.ok) return null;
    const v = JSON.parse(r.text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
const writeJson = (root, dir, name, value) => {
  try {
    writeTextInside(root, ["state", "packs", dir], name, `${JSON.stringify(value)}\n`, { maxBytes: MAX_STATE });
    return true;
  } catch {
    return false;
  }
};

/** The plan this session works on: { planId, project } or null. */
export function readPlanPointer(root, session) {
  if (!validSession(session)) return null;
  const v = readJson(root, "current", `${sha(session)}.json`);
  return v && typeof v.planId === "string" && typeof v.project === "string" ? { planId: v.planId, project: v.project, at: Number(v.at) || 0 } : null;
}
export function writePlanPointer(root, session, { planId, project }, now = Date.now()) {
  if (!validSession(session)) return false;
  return writeJson(root, "current", `${sha(session)}.json`, { planId, project, at: now });
}

/** The newest session a SessionStart hook saw in this project: { session, source, at } or null. */
export function readCurrentSession(root, project) {
  const v = readJson(root, "current-session", `${sha(project)}.json`);
  return v && validSession(v.session) ? { session: v.session, source: typeof v.source === "string" ? v.source.slice(0, 20) : null, at: Number(v.at) || 0, ppid: Number.isInteger(v.ppid) ? v.ppid : null } : null;
}
/**
 * `ppid`: the process that started the hook, which is the host: the MCP server's own parent is the same host process. `wrapped`: that process is a
 * shell, so a wrapper sits between the host and the hook and the pointer cannot bind to a server (doctor says so).
 */
export function writeCurrentSession(root, project, { session, source = null, ppid = null, wrapped = false }, now = Date.now()) {
  if (!validSession(session)) return false;
  return writeJson(root, "current-session", `${sha(project)}.json`, { session, source, at: now, ...(Number.isInteger(ppid) ? { ppid } : {}), ...(wrapped ? { wrapped: true } : {}) });
}

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "fish", "ash", "ksh", "csh", "tcsh"]);
/** Is the hook's parent a shell (a wrapper between the host and the hook)? true | false | null when it cannot be told (Linux only: /proc/<pid>/comm). */
export function parentIsShell(ppid = process.ppid) {
  if (process.platform !== "linux" || !Number.isInteger(ppid) || ppid <= 0) return null;
  try {
    return SHELLS.has(fs.readFileSync(`/proc/${ppid}/comm`, "utf8").trim().toLowerCase());
  } catch {
    return null;
  }
}

/** How many projects' pointers were written by a hook whose parent is a shell (they cannot bind to a server: the env's session id stands). For doctor. */
export function wrappedPointerCount(root) {
  try {
    const dir = path.join(root, "state", "packs", "current-session");
    let n = 0;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      const r = readTextInside(root, ["state", "packs", "current-session"], f, { maxBytes: MAX_STATE });
      if (r.ok && JSON.parse(r.text)?.wrapped === true) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

/**
 * `plan status` was just shown for this session (a second hook entry running the same prompt must not show it again): the hash of what was shown
 * and when. The same screen inside `windowMs` counts as shown; a changed plan is another screen.
 */
export function markStatusShown(root, session, text, now = Date.now()) {
  if (!validSession(session)) return false;
  return writeJson(root, "status-shown", `${sha(session)}.json`, { h: sha(text), at: now });
}
export function statusShownRecently(root, session, text, { now = Date.now(), windowMs = 30_000 } = {}) {
  if (!validSession(session)) return false;
  const v = readJson(root, "status-shown", `${sha(session)}.json`);
  return Boolean(v && v.h === sha(text) && Number.isFinite(v.at) && Math.abs(now - v.at) < windowMs);
}

/** `plan snooze`: the nudge stays quiet for this session. */
export function snoozeSession(root, session, now = Date.now()) {
  if (!validSession(session)) return false;
  return writeJson(root, "snooze", `${sha(session)}.json`, { at: now });
}
export const isSnoozed = (root, session) => (validSession(session) ? readJson(root, "snooze", `${sha(session)}.json`) !== null : false);

/**
 * The session id the MCP server should use for this call: Codex's per-call `_meta.sessionId`, else Claude Code's env id, unless the
 * SessionStart pointer is newer than this server's start and names another session. → { session } or { session: null, why }.
 */
export function resolveSession({ meta = null, env = process.env, root, project = null, serverStart = Date.now(), ppid = process.ppid } = {}) {
  const fromMeta = meta && typeof meta === "object" ? meta.sessionId : null;
  if (validSession(fromMeta)) return { session: fromMeta, via: "meta" };
  const fromEnv = env?.CLAUDE_CODE_SESSION_ID;
  let session = validSession(fromEnv) ? fromEnv : null;
  if (root && project) {
    const cur = readCurrentSession(root, project);
    // Only a start that keeps this process but changes the session (/clear, /resume) can make the env id stale; a second terminal's plain
    // startup must not move this server's calls to its own session.
    // The pointer also carries the host process that wrote it: another terminal's /clear (another host process) never moves this server. (A hook that
    // a shell wrapper starts has another parent than the server's: then the pointer is not used and the env id stands, as before the pointer.)
    if (cur && cur.at > serverStart && cur.session !== session && STALE_SOURCES.includes(cur.source) && cur.ppid !== null && cur.ppid === ppid) session = cur.session;
  }
  return session ? { session, via: "env" } : { session: null, why: "this host gave the server no session id" };
}
