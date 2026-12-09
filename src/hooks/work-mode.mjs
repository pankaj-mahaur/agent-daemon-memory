// Work modes: how the agent works on the current task (plan only, read only, one part at a
// time, …). The user picks one (/<plugin>:mode, $<package>-mode, the memory_mode tool) or the
// prompt hook notices one in the user's own typed words. Per session, in ad's state folder
// (one small JSON file per session, no store change). A new session starts at `auto`.
//
// Guidance only, with one exception: while `read-only` is on, tool.before asks before a
// file write or a git write. No mode grants anything: `commit-each` and `ship` only note
// that the user said so in this task; the agent still names each commit, push or deploy,
// and every existing rule and self-protection check still applies.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../ad-root.mjs";
import { PRODUCT } from "../product.mjs";

/** name → one-line meaning (shown to the user and injected into the agent's context). */
export const MODES = Object.freeze({
  auto: "picks the fitting way of working per task and keeps going between parts without waiting for 'continue'",
  "plan-only": "plan first: write and review the plan, no product code until the user approves it",
  "read-only": "read and report only: no file edits, no git writes, no restarts",
  guided: "give one numbered step at a time for the user to run, wait for their output, then the next",
  "part-by-part": "one part at a time (build, test, review), report N of M, move on without waiting",
  "step-through": "one part at a time, wait for the user's 'next' after each part",
  nonstop: "keep going to the end, take own picks on matters of taste and note them",
  loop: "repeat the work under a stated stop condition and budget until it is met",
  parallel: "after the plan, split independent parts across subagents and verify each result",
  "commit-each": "the user asked for a commit at each milestone in this task: name each commit, stage files by name, never push",
  ship: "the user asked to push (and deploy only if they said deploy or live) in this task: name each push or deploy before it runs",
});

export const MODE_NAMES = Object.freeze(Object.keys(MODES));
const WRITERS = new Set(["part-by-part", "step-through", "nonstop", "loop", "parallel", "commit-each", "ship"]);

/** Every mode, every time: no mode is permission to commit, push, deploy, delete or spend. */
export const HARD_RULE = "No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.";

// The phrase table: lower-case, matched on word boundaries. English and common Hinglish.
const PHRASES = [
  ["plan-only", ["plan first", "plan out first", "plan pehle", "pehle plan", "make a plan", "plan only", "only plan", "just plan", "code mat karo", "don't code yet", "dont code yet", "do not code yet", "no code yet"]],
  ["read-only", ["just tell me", "just check", "bas check karo", "check karke batao", "check kar ke batao", "read only", "read-only", "don't change anything", "dont change anything", "do not change anything", "don't edit anything", "do not edit anything", "kuch change mat karo"]],
  ["guided", ["give me cmd", "give me the cmd", "give me the command", "give me commands", "guide me", "khud karunga", "i will run it", "i'll run it", "i will run them", "i'll run them"]],
  ["part-by-part", ["one by one", "section by section", "part by part", "one part at a time", "sequence wise", "ek ek karke"]],
  ["step-through", ["wait for me after each", "wait after each part", "wait after every part", "stop after each part", "har part ke baad ruko"]],
  ["nonstop", ["go on", "bina ruke", "go ahead finish it", "finish all work", "finish it all", "don't stop", "dont stop", "do not stop", "keep going", "khud se karte rho", "khud se karte raho"]],
  ["loop", ["loop mode", "use the loop", "until it is done", "until it's done", "untill done", "until done", "jab tak ho na jaye"]],
  ["parallel", ["use sub agents", "use sub agent", "use subagents", "use subagent", "sub agents", "sub-agents", "subagents", "deploy sub agents", "in parallel", "parallel mein"]],
  ["commit-each", ["commit and next", "commit karke next", "commit each", "commit after each", "commit every part", "commit each part"]],
  ["ship", ["push it", "push aur deploy", "make it live", "deploy it", "ship it", "push kar do", "push karo"]],
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TABLE = PHRASES.map(([mode, list]) => [mode, new RegExp(`(?<![\\w'-])(?:${list.map(esc).join("|")})(?![\\w'-])`)]);
// "don't push it", "do not ship it", "mat push karo": a negated ship or commit is no ask.
const NEGATED = /(?:\bdon'?t|\bdo not|\bnever|\bnot|\bmat)\s+(?:\w+\s+)?$/;

/** Order a list, apply the combining rules → { modes, note } (note: what was dropped and why). */
export function combine(list) {
  let modes = [...new Set(list.filter((m) => MODE_NAMES.includes(m) && m !== "auto"))];
  const notes = [];
  if (modes.includes("read-only") && modes.some((m) => WRITERS.has(m))) {
    notes.push(`read-only can't combine with ${modes.filter((m) => WRITERS.has(m)).join(", ")}: read-only kept`);
    modes = modes.filter((m) => !WRITERS.has(m));
  }
  if (modes.includes("nonstop") && (modes.includes("guided") || modes.includes("read-only"))) {
    notes.push("guided and read-only override nonstop");
    modes = modes.filter((m) => m !== "nonstop");
  }
  if (modes.includes("step-through") && modes.includes("part-by-part")) modes = modes.filter((m) => m !== "part-by-part");
  modes.sort((a, b) => MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b));
  return { modes, note: notes.join("; ") || null };
}

/** The modes a typed prompt names (deterministic phrase table) → [] when none. */
export function detectModes(prompt) {
  const text = String(prompt ?? "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (!text.trim() || text.length > 20_000) return [];
  const found = [];
  for (const [mode, re] of TABLE) {
    const m = re.exec(text);
    if (!m) continue;
    if ((mode === "ship" || mode === "commit-each") && NEGATED.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
    found.push(mode);
  }
  return combine(found).modes;
}

// The typed command: /<plugin>:mode, the short /mode (when it can only be ours), $<package>-mode.
const FORMS = {
  claude: new RegExp(`^\\s*/${esc(PRODUCT.plugin)}:mode(?=\\s|$)`),
  codex: new RegExp(`^\\s*\\$${esc(PRODUCT.package)}-mode(?=\\s|$)`),
};
const BARE = /^\s*\/mode(?=\s|$)/;
export const looksBareMode = (prompt) => typeof prompt === "string" && BARE.test(prompt);

/** The words after the host's mode command ("" alone), or null when the prompt isn't one. */
export function modeCommand(prompt, host, { bare = false } = {}) {
  const form = FORMS[host];
  if (!form || typeof prompt !== "string") return null;
  const m = form.exec(prompt) ?? (bare && host === "claude" ? BARE.exec(prompt) : null);
  return m ? prompt.slice(m[0].length).trim() : null;
}

/** Parse "part-by-part commit-each" / "off" / "" → { action: "get"|"off"|"set", modes, bad }. */
export function parseModeArgs(text) {
  const words = String(text ?? "").toLowerCase().split(/[\s,+]+/).filter(Boolean);
  if (!words.length) return { action: "get", modes: [], bad: [] };
  if (words.length === 1 && (words[0] === "off" || words[0] === "auto" || words[0] === "reset")) return { action: "off", modes: [], bad: [] };
  const bad = words.filter((w) => !MODE_NAMES.includes(w) || w === "auto");
  return { action: "set", modes: words.filter((w) => !bad.includes(w)), bad };
}

/* ------------------------------------------------------------------ */
/* State: <adRoot>/state/work-modes/<session hash>.json                */
/* ------------------------------------------------------------------ */

const dirOf = (root) => path.join(root, "state", "work-modes");
const key = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 32);
const fileOf = (session, root) => path.join(dirOf(root), `${key(session)}.json`);
const projectKey = (dir) => {
  let r = path.resolve(String(dir));
  try {
    r = fs.realpathSync.native(r); // macOS: /var is /private/var in a server's cwd
  } catch {
    // gone: as spelled
  }
  return process.platform === "win32" || process.platform === "darwin" ? r.toLowerCase() : r;
};
const CURRENT = (root) => path.join(dirOf(root), "current.json");
const KEEP_MS = 14 * 86_400_000;

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
function writeJson(f, value) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, f);
}

/** The ways a mode is recorded: "user" only by the typed command, "detected" from the user's typed words, "tool" by the memory_mode tool (an agent's call). */
export const SOURCES = Object.freeze(["user", "detected", "tool"]);

/** A record that exists but can't be trusted: not a list of modes, or a mode name this version doesn't know. */
const unreadable = (r) => !r || !Array.isArray(r.modes) || r.modes.some((m) => !MODE_NAMES.includes(m));

/**
 * This session's mode record → { modes, source: "user"|"detected"|"tool"|null, at, corrupt }.
 * One rule for an unknown mode name, here and in modeRecordState: the record is corrupt (the known
 * names are still returned, so the user sees them; callers that enforce a mode fail safe on corrupt).
 */
export function readMode(session, { root = adRoot() } = {}) {
  const empty = { modes: [], source: null, at: null, corrupt: false };
  if (!session) return empty;
  const f = fileOf(session, root);
  if (!fs.existsSync(f)) return empty;
  const r = readJson(f);
  if (!r || !Array.isArray(r.modes)) return { ...empty, corrupt: true };
  return { modes: combine(r.modes).modes, source: SOURCES.includes(r.source) ? r.source : null, at: r.at ?? null, corrupt: unreadable(r) };
}

/** Whether this session's mode record is missing, readable, or present but corrupt (callers fail safe on corrupt). */
export function modeRecordState(session, { root = adRoot() } = {}) {
  if (!session) return "missing";
  const f = fileOf(session, root);
  if (!fs.existsSync(f)) return "missing";
  return unreadable(readJson(f)) ? "corrupt" : "ok";
}

/** Save this session's modes (an empty list: back to auto, the file removed). */
export function writeMode(session, modes, source, { root = adRoot(), now = Date.now() } = {}) {
  if (!session) return false;
  const f = fileOf(session, root);
  const { modes: list } = combine(modes);
  if (!list.length) {
    fs.rmSync(f, { force: true });
    return true;
  }
  writeJson(f, { modes: list, source, at: now });
  return true;
}

/** Remember the newest session per project folder (the memory_mode tool has no session id). */
export function noteCurrentSession(session, dir, { root = adRoot(), now = Date.now() } = {}) {
  if (!session || !dir) return;
  const all = readJson(CURRENT(root)) ?? {};
  const k = projectKey(dir);
  if (all[k]?.session === session) return;
  for (const [p, v] of Object.entries(all)) if (!v?.at || now - v.at > KEEP_MS) delete all[p];
  all[k] = { session: String(session).slice(0, 200), at: now };
  writeJson(CURRENT(root), all);
  pruneOld({ root, now });
}

export function currentSession(dir, { root = adRoot() } = {}) {
  if (!dir) return null;
  return (readJson(CURRENT(root)) ?? {})[projectKey(dir)]?.session ?? null;
}

function pruneOld({ root, now }) {
  try {
    for (const name of fs.readdirSync(dirOf(root))) {
      if (!/^[0-9a-f]{32}\.json$/.test(name)) continue;
      const f = path.join(dirOf(root), name);
      if (now - fs.statSync(f).mtimeMs > KEEP_MS) fs.rmSync(f, { force: true });
    }
  } catch {
    // best-effort
  }
}

/* ------------------------------------------------------------------ */
/* What the user and the agent see                                    */
/* ------------------------------------------------------------------ */

export const label = (modes) => (modes.length ? modes.join(" + ") : "auto");
export const meaning = (modes) => (modes.length ? modes.map((m) => `${m}: ${MODES[m]}`).join("; ") : `auto: ${MODES.auto}`);

/** The context the agent reads: ≤ 2 short lines; nothing while auto stays auto. */
export function contextLines(modes, { changed = false } = {}) {
  if (!modes.length && !changed) return null;
  const first = `Work mode: ${label(modes)} (${meaning(modes)}).`;
  const second = changed ? `Say in one line that you are now working in ${label(modes)} mode. ${HARD_RULE}` : HARD_RULE;
  return `${first}\n${second}`;
}

/** The line the user sees after the command. */
export function statusLine(modes, { source = null, note = null } = {}) {
  return `${PRODUCT.displayName}: work mode ${label(modes)}${source === "detected" ? " (from your prompt)" : source === "tool" ? " (set by the agent)" : ""}: ${meaning(modes)}${note ? ` (${note})` : ""}.`;
}

/**
 * The prompt hook's step → { systemMessage?, context? } or null.
 * typed: the prompt is the user's own (prompt-source verdict); generated prompts never set a mode.
 */
export function promptStep({ prompt, session, host, typed, generated = false, bare = false, cwd = null, root = adRoot(), now = Date.now() }) {
  if (!session) return null;
  if (cwd) noteCurrentSession(session, cwd, { root, now });
  const before = readMode(session, { root });
  const cmd = modeCommand(prompt, host, { bare });
  if (cmd !== null) {
    if (!typed) return null;
    const p = parseModeArgs(cmd);
    if (p.action === "get") return { systemMessage: statusLine(before.modes, { source: before.source }), context: contextLines(before.modes) };
    if (p.action === "off") {
      writeMode(session, [], "user", { root, now });
      return { systemMessage: statusLine([]), context: contextLines([], { changed: before.modes.length > 0 }) };
    }
    if (!p.modes.length) return { systemMessage: `${PRODUCT.displayName}: unknown work mode ${p.bad.join(", ")}. Modes: ${MODE_NAMES.join(", ")}, or off.`, context: null };
    const c = combine(p.modes);
    writeMode(session, c.modes, "user", { root, now });
    const note = [p.bad.length ? `unknown: ${p.bad.join(", ")}` : null, c.note].filter(Boolean).join("; ") || null;
    return { systemMessage: statusLine(c.modes, { note }), context: contextLines(c.modes, { changed: label(c.modes) !== label(before.modes) }) };
  }
  // Detection: only the user's own typed words, never a generated or injected prompt; a mode
  // the user set wins over one noticed in a prompt.
  if (typed && !generated && before.source !== "user") {
    const found = detectModes(prompt);
    if (found.length && label(found) !== label(before.modes)) {
      writeMode(session, found, "detected", { root, now });
      return { context: contextLines(found, { changed: true }) };
    }
  }
  return before.modes.length ? { context: contextLines(before.modes) } : null;
}

/* ------------------------------------------------------------------ */
/* tool.before: read-only asks before writes                           */
/* ------------------------------------------------------------------ */

const WRITE_TOOLS = /^(?:Write|Edit|MultiEdit|NotebookEdit|apply_patch|ApplyPatch|str_replace_based_edit_tool)$/i;
const GIT_WRITE = /\bgit\s+(?:-[Cc]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*(?:commit|push|merge|rebase|reset|revert|cherry-pick|am|apply|add|rm|mv|tag|stash|clean|restore|switch|checkout|branch\s+-[dDmM]|pull|init|clone)\b/;
const FILE_WRITE = /(?:^|[;&|(]\s*|\s)(?:rm|mv|cp|touch|mkdir|rmdir|truncate|tee|chmod|chown|ln)\s|\bsed\s+(?:-\w*\s+)*-i|\bperl\s+-\w*i|(?<![<>&\d])>>?\s*(?!&|\/dev\/null)[^\s|&;]/;

/** Is this call a file write or a git write? */
export function isWriteCall(input, commandText) {
  const name = String(input?.tool_name ?? "");
  if (WRITE_TOOLS.test(name)) return "a file edit";
  const cmd = String(commandText ?? "");
  if (/^\*\*\* Begin Patch/m.test(cmd)) return "a file edit";
  if (GIT_WRITE.test(cmd)) return "a git write";
  if (FILE_WRITE.test(cmd)) return "a file change";
  return null;
}

/** read-only on for this session and the call writes → the ask's reason, else null. */
export function readOnlyReason(input, commandText, { root = adRoot(), host = "claude" } = {}) {
  const session = input?.session_id;
  if (!session) return null;
  // Cheap: one small file, only when it exists.
  const { modes, corrupt } = readMode(session, { root });
  // A record this version can't read fails safe, as verify does: asks before writes.
  if (!corrupt && !modes.includes("read-only")) return null;
  const what = isWriteCall(input, commandText);
  if (what && corrupt && !modes.includes("read-only")) return `The work mode record for this session can't be read, so it is treated as read-only: this is ${what}. Allow it only if the user wants it; ${host === "codex" ? `$${PRODUCT.package}-mode off` : `/${PRODUCT.plugin}:mode off`} resets it.`;
  return what ? `Work mode read-only is on for this session: this is ${what}. Allow it only if the user wants it; ${host === "codex" ? `$${PRODUCT.package}-mode off` : `/${PRODUCT.plugin}:mode off`} ends read-only.` : null;
}

/* ------------------------------------------------------------------ */
/* The memory_mode tool                                               */
/* ------------------------------------------------------------------ */

/** Modes that only narrow what the agent does: the memory_mode tool may set these. */
export const TIGHTENING = Object.freeze(["plan-only", "read-only", "guided", "part-by-part", "step-through"]);

/**
 * get / set the mode of the newest session the prompt hook saw in this project folder.
 * The tool is an agent's call, so it may only tighten (plan-only, read-only, guided,
 * part-by-part, step-through) and its record says source "tool". It never relaxes, replaces or
 * clears a mode the user set (source "user", the typed command) or one noticed in the user's own
 * words (source "detected"): it can only add tightening modes to those. nonstop, loop, parallel,
 * commit-each and ship, and `off` over a user's mode, are the user's own mode command.
 */
export function modeTool(args, { cwd, root = adRoot(), now = Date.now() } = {}) {
  const session = currentSession(cwd, { root });
  if (!session) return "No session recorded for this project yet: the prompt hook sets one on the next prompt (work mode: auto).";
  const before = readMode(session, { root });
  if ((args.action ?? "get") === "get" || !args.mode) return statusLine(before.modes, { source: before.source });
  const p = parseModeArgs(args.mode);
  if (p.action === "set" && !p.modes.length) return `Unknown work mode ${p.bad.join(", ")}. Modes: ${MODE_NAMES.join(", ")}, or off.`;
  const own = `only the user's own mode command can do that (${PRODUCT.displayName}: ${label(before.modes)} stays)`;
  const theirs = before.modes.length > 0 && (before.source !== "tool" || before.corrupt);
  if (before.corrupt) return `The session's mode record can't be read, so the tool changes nothing: ${own}.`;
  if (p.action === "off") {
    if (theirs) return `Work mode stays ${label(before.modes)}: it was set by ${before.source === "detected" ? "your own words" : "the user"}; ${own}.`;
    writeMode(session, [], "tool", { root, now });
    return statusLine([]);
  }
  const loosening = p.modes.filter((m) => !TIGHTENING.includes(m));
  if (loosening.length) return `Work mode stays ${label(before.modes)}: ${loosening.join(", ")} would loosen it; ${own}. The tool may set ${TIGHTENING.join(", ")}.`;
  const c = combine(theirs ? [...before.modes, ...p.modes] : p.modes);
  // Adding to the user's mode keeps their source: a tool call never turns it into the agent's.
  writeMode(session, c.modes, theirs ? before.source : "tool", { root, now });
  return statusLine(c.modes, { source: theirs ? before.source : "tool", note: c.note });
}
