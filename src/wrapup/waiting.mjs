// The one line a new session gets when an earlier one in this project ended with a correction or edits and nobody wrapped it up. It is for the
// agent, not the user: it names the tool that gives the brief, and leaves it to the agent whether anything is worth saving. Numbers and fixed
// words only, no text of the project's or of the session's.
//
// The line may lead to nothing that stops or asks:
//   - once for each waiting session, ever (state.mjs claimOffer), and never for one that ended more than WAITING_DAYS ago
//   - only in mode `auto` (config.mjs), in a session someone sits in front of, where recall is on
//   - only where the host runs the two tools without its own permission question (runsUnasked). Elsewhere nothing is said: the typed command
//     brings its own permission, and `setup --allow-wrapup` adds the two rules for good.
//
// Two renderers call this, as for the guide (packs/guide.mjs): the tail hook in runSessionStart and the plugin's early branch. Anything that
// throws adds nothing.

import fs from "node:fs";
import path from "node:path";
import { claudeConfigDir } from "../env/host-dirs.mjs";
import { wrapupAllowRules } from "../memory-install/allow-rules.mjs";
import { effectiveMode } from "./config.mjs";
import { sessionKind } from "./hooks.mjs";
import { claimOffer, listWaiting } from "./state.mjs";
import { DAY_MS } from "./util.mjs";

export const WAITING_DAYS = 7;
/** A session that is new: not a resumed or forked one, and not one that goes on after a compaction. */
export const WAITING_SOURCES = Object.freeze(["startup", "clear"]);
const MAX_SETTINGS_BYTES = 1024 * 1024;

/** The permission modes in which Claude Code decides about a tool by itself. */
const UNASKED_MODES = new Set(["auto", "bypassPermissions"]);

/** The permission part of one settings file: { mode, allow, ask, deny }. A file that is missing or can't be read says nothing. */
function permissionsOf(file) {
  let p = null;
  try {
    if (fs.statSync(file).size <= MAX_SETTINGS_BYTES) p = JSON.parse(fs.readFileSync(file, "utf8"))?.permissions;
  } catch {
    // no such file, or not JSON
  }
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  return { mode: typeof p?.defaultMode === "string" ? p.defaultMode : null, allow: list(p?.allow), ask: list(p?.ask), deny: list(p?.deny) };
}

const serverOf = (tool) => tool.slice(0, tool.lastIndexOf("__"));
/** A rule with `*` against a name, part by part (no regular expression: the rule can be a repository's). */
function globs(rule, tool) {
  const parts = rule.split("*");
  const last = parts.pop();
  let at = 0;
  for (const [i, part] of parts.entries()) {
    const found = i === 0 ? (tool.startsWith(part) ? 0 : -1) : tool.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return tool.length - last.length >= at && tool.endsWith(last);
}
/** Does a permission rule name this tool: by its name, by its server, or with a `*`? */
const names = (rule, tool) => rule === tool || rule === serverOf(tool) || (rule.includes("*") && globs(rule, tool));
/** The host takes a `*` in a rule that allows only after the server's whole name. */
const allows = (rule, tool) => names(rule, tool) && (!rule.includes("*") || rule.startsWith(`${serverOf(tool)}__`));

/**
 * Would Claude Code run both wrap-up tools without asking the user? Yes when both are allowed by a rule, or when the user's own mode decides
 * by itself. A rule that asks or denies wins, and a project's settings never count as such a mode (the host doesn't take it from them either).
 * @param {{ cwd: string, plugin?: boolean, permissionMode?: string|null, env?: object, home?: string }} o
 *   permissionMode: the session's own mode, when the host's payload names it
 */
export function runsUnasked({ cwd, plugin = false, permissionMode = null, env = process.env, home }) {
  const user = permissionsOf(path.join(claudeConfigDir({ env, home }), "settings.json"));
  const project = ["settings.json", "settings.local.json"].map((f) => permissionsOf(path.join(cwd, ".claude", f)));
  const all = [user, ...project];
  const tools = wrapupAllowRules({ plugin });
  if (tools.some((t) => all.some((p) => [...p.ask, ...p.deny].some((rule) => names(rule, t))))) return false;
  if (tools.every((t) => all.some((p) => p.allow.some((rule) => allows(rule, t))))) return true;
  if (typeof permissionMode === "string") return UNASKED_MODES.has(permissionMode);
  return UNASKED_MODES.has(user.mode) && project.every((p) => p.mode === null || UNASKED_MODES.has(p.mode));
}

/** The line about one marker (state.mjs writePending). */
export function waitingText({ corrections = 0, edits = false } = {}) {
  const n = Number.isSafeInteger(corrections) && corrections > 0 ? corrections : 0;
  const what = [n ? `${n} correction${n === 1 ? "" : "s"}` : null, edits === true ? "files edited" : null].filter(Boolean).join(", ");
  return `An earlier session here (${what}) ended before its lessons were saved. Optional, after the user's request: \`wrapup_brief\` with \`last: true\` gives its brief, \`wrapup_submit\` saves what is worth keeping. It needs no question to the user and no report.`;
}

const readable = (file) => {
  try {
    return typeof file === "string" && fs.statSync(file).isFile();
  } catch {
    return false;
  }
};

/**
 * The line for this start, or null.
 * @param {{ cwd: string, source?: string|null, sessionId?: string|null, host?: string|null, plugin?: boolean, permissionMode?: string|null,
 *           env?: object, home?: string, now?: number, recallOff?: boolean|(() => Promise<boolean>), signal?: AbortSignal }} o
 *   recallOff: the answer, or a function asked only when there is a line to show
 *   signal: aborted when the caller's time cap passed: a line nobody sees is not marked as said
 */
export async function waitingLine({ cwd, source = null, sessionId = null, host = null, plugin = false, permissionMode = null, env = process.env, home, now = Date.now(), recallOff = false, signal } = {}) {
  try {
    if (host !== "claude" || !WAITING_SOURCES.includes(source) || recallOff === true) return null;
    const kind = sessionKind(env);
    if (kind.headless || kind.worker || kind.flowRun) return null;
    // The newest one, since that is the one `last: true` answers with. Without its transcript there is nothing to make a brief of.
    const m = listWaiting(cwd, { except: sessionId })[0];
    if (!m || !(now - m.ended_at <= WAITING_DAYS * DAY_MS) || !(m.corrections > 0 || m.edits === true) || !readable(m.transcript)) return null;
    if (effectiveMode({ env }) !== "auto" || !runsUnasked({ cwd, plugin, permissionMode, env, home })) return null;
    const { neverValid } = await import("../memory/scope.mjs");
    if (neverValid(cwd, { env, home })) return null; // (the server serves no project there)
    if (typeof recallOff === "function" && (await recallOff())) return null;
    if (signal?.aborted) return null;
    return claimOffer(cwd, m.session) ? waitingText(m) : null;
  } catch {
    return null;
  }
}

/** The tail hook for runSessionStart (hooks/step-table.mjs SESSION_START_TAIL), a paragraph of its own after what is there. */
export async function waitingTail({ opts, text = "", recallOff = false, signal }) {
  const line = await waitingLine({
    cwd: opts.projectRoot ?? opts.cwd,
    source: opts.source ?? null,
    sessionId: opts.sessionId ?? null,
    host: opts.host ?? null,
    plugin: opts.plugin === true,
    permissionMode: opts.permissionMode ?? null,
    env: opts.env ?? process.env,
    now: opts.now ?? Date.now(),
    recallOff: recallOff === true || opts.recall === false,
    ...(signal ? { signal } : {}),
  });
  return line && text ? `\n${line}` : line;
}
