// Work modes: how the agent works on the current task (read only, one part at a time, nonstop, …). The user picks one (/<plugin>:mode, $<package>-mode, the memory_mode tool) or the
// prompt hook notices one in the user's own typed words. Per session, in ad's state folder
// (one small JSON file per session, no store change). A new session starts at `auto`.
//
// Guidance only: a mode is one line in the agent's context. No mode asks, denies, or makes the
// agent wait. No mode grants anything: `commit-each` and `ship` only note
// that the user said so in this task; the agent still names each commit, push or deploy,
// and every existing rule and the delete block still apply.
//
// Presets (flows) read the session's mode through readSessionMode (the same read the
// memory_mode tool answers from) and act only on a mode the user set (source "user"): a mode
// noticed in a prompt (source "detected") is shown as a suggestion and never acted on.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { PRODUCT } from "../product.mjs";
import {
  COMBINED, CURRENT, HARD_RULE, KEEP_MS, MODES, MODE_NAMES, SOURCES, STRICTNESS, TIGHTENING, combinedMeaning, combine, currentSession, dirOf, fileOf, isTightening, label, meaning,
  projectKey, readJson, readMode, readSessionMode, strictest,
} from "../work-mode-core.mjs";

export { COMBINED, HARD_RULE, MODES, MODE_NAMES, SOURCES, STRICTNESS, TIGHTENING, combinedMeaning, combine, currentSession, isTightening, label, meaning, readMode, readSessionMode, strictest };


// The built-in phrase table: lower-case, matched on word boundaries, generic English trigger
// words only. Anyone's own phrasings (another language, a personal shorthand) go in the
// user-editable file <ad root>/work-mode-phrases.json, never in this table:
//   { "<mode>": ["a phrase", ...], ... }   (known mode names only; phrases of 3-60 characters)
// read-only is never in it and never taken from that file: a phrase in a prompt is no order to
// change nothing for the rest of the session. The user types that mode.
const PHRASES = [
  ["part-by-part", ["one by one", "section by section", "part by part", "one part at a time"]],
  ["nonstop", ["finish all the work", "finish it all", "don't stop", "dont stop", "do not stop", "keep going", "without stopping"]],
  ["loop", ["loop mode", "use the loop", "until it is done", "until it's done", "until done"]],
  ["parallel", ["use sub agents", "use sub agent", "use subagents", "use subagent", "sub agents", "sub-agents", "subagents", "in parallel"]],
  ["commit-each", ["commit each", "commit after each", "commit every part", "commit each part"]],
  ["ship", ["push it", "make it live", "deploy it", "ship it"]],
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tableOf = (list) => list.map(([mode, words]) => [mode, new RegExp(`(?<![\\w'-])(?:${words.map(esc).join("|")})(?![\\w'-])`)]);
const TABLE = tableOf(PHRASES);
// "don't push it", "do not ship it": a negated ship or commit is no ask.
const NEGATED = /(?:\bdon'?t|\bdo not|\bnever|\bnot)\s+(?:\w+\s+)?$/;

const PHRASES_FILE = "work-mode-phrases.json";
const MAX_USER_PHRASES = 60;
/** The user's file is read on every typed prompt: a file over this size adds nothing. */
export const MAX_PHRASES_BYTES = 64 * 1024;

/**
 * The user's own extra trigger phrases, from <ad root>/work-mode-phrases.json → [[mode, [phrase…]]…]
 * (the same shape as the built-in table). A missing, unreadable or malformed file adds nothing;
 * unknown mode names, `auto`, `read-only`, and phrases outside 3-60 characters are skipped.
 */
export function loadUserPhrases({ root = adRoot() } = {}) {
  let raw;
  try {
    const f = path.join(root, PHRASES_FILE);
    if (fs.statSync(f).size > MAX_PHRASES_BYTES) return [];
    raw = JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return [];
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const out = [];
  let count = 0;
  for (const [mode, list] of Object.entries(raw)) {
    if (!MODE_NAMES.includes(mode) || mode === "auto" || mode === "read-only" || !Array.isArray(list)) continue;
    const words = [];
    for (const w of list) {
      if (typeof w !== "string" || count >= MAX_USER_PHRASES) continue;
      const t = w.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
      if (t.length < 3 || t.length > 60) continue;
      words.push(t);
      count++;
    }
    if (words.length) out.push([mode, words]);
  }
  return out;
}

/**
 * The modes a typed prompt names (deterministic phrase table) → [] when none.
 * extra: the user's own phrases (loadUserPhrases); the built-in table is English only.
 */
export function detectModes(prompt, { extra = [] } = {}) {
  const text = String(prompt ?? "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (!text.trim() || text.length > 20_000) return [];
  const found = [];
  const table = extra.length ? [...TABLE, ...tableOf(extra)] : TABLE;
  for (const [mode, re] of table) {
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

function writeJson(f, value) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, f);
}

/** Save this session's modes (an empty list: back to auto, the file removed). */
export function writeMode(session, modes, source, { root = adRoot(), now = Date.now(), toolModes = [] } = {}) {
  if (!session) return false;
  const f = fileOf(session, root);
  const { modes: list } = combine(modes);
  if (!list.length) {
    fs.rmSync(f, { force: true });
    return true;
  }
  const added = [...new Set(toolModes)].filter((m) => list.includes(m));
  writeJson(f, { modes: list, source, at: now, ...(added.length ? { toolModes: added } : {}) });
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

/**
 * The context the agent reads: ≤ 2 short lines; nothing while auto stays auto. `asked`: the user typed the mode command, so there is always
 * an answer (its skill reads "no line" as "the hook isn't running"). `unknown`: what they typed is no mode, so nothing changed.
 */
export function contextLines(modes, { changed = false, asked = false, unknown = false } = {}) {
  if (!modes.length && !changed && !asked) return null;
  const first = `${unknown ? `What the user typed is not a work mode (${MODE_NAMES.join(", ")}, or off), so nothing changed. ` : ""}Work mode: ${label(modes)} (${meaning(modes)}).`;
  const second = changed ? `Say in one line that you are now working in ${label(modes)} mode. ${HARD_RULE}` : HARD_RULE;
  return `${first}\n${second}`;
}

/** The line the user sees after the command. */
export function statusLine(modes, { source = null, note = null, added = [] } = {}) {
  // A mode an agent's tool call added to the user's own is named as the agent's, never as "set by you".
  const by = added.length ? `; the agent added ${added.join(", ")}` : "";
  return `${PRODUCT.displayName}: work mode ${label(modes)}${source === "detected" ? ` (from your prompt${by})` : source === "tool" ? " (set by the agent)" : source === "user" ? ` (set by you${by})` : ""}: ${meaning(modes)}${note ? ` (${note})` : ""}.`;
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
    if (p.action === "get") return { systemMessage: statusLine(before.modes, { source: before.source, added: before.toolModes }), context: contextLines(before.modes, { asked: true }) };
    if (p.action === "off") {
      writeMode(session, [], "user", { root, now });
      return { systemMessage: statusLine([]), context: contextLines([], { changed: before.modes.length > 0, asked: true }) };
    }
    if (!p.modes.length) return { systemMessage: `${PRODUCT.displayName}: unknown work mode ${p.bad.join(", ")}. Modes: ${MODE_NAMES.join(", ")}, or off.`, context: contextLines(before.modes, { asked: true, unknown: true }) };
    const c = combine(p.modes);
    writeMode(session, c.modes, "user", { root, now });
    const note = [p.bad.length ? `unknown: ${p.bad.join(", ")}` : null, c.note].filter(Boolean).join("; ") || null;
    return { systemMessage: statusLine(c.modes, { note }), context: contextLines(c.modes, { changed: label(c.modes) !== label(before.modes) }) };
  }
  // Detection: only the user's own typed words, never a generated or injected prompt; a mode
  // the user set wins over one noticed in a prompt.
  if (typed && !generated && before.source !== "user") {
    const found = detectModes(prompt, { extra: loadUserPhrases({ root }) });
    if (found.length && label(found) !== label(before.modes)) {
      writeMode(session, found, "detected", { root, now });
      return { context: contextLines(found, { changed: true }) };
    }
  }
  return before.modes.length ? { context: contextLines(before.modes) } : null;
}

/* ------------------------------------------------------------------ */
/* The memory_mode tool                                               */
/* ------------------------------------------------------------------ */

/**
 * get / set the mode of a session. `session` is the caller's own session id when the host
 * gives the server one (CLAUDE_CODE_SESSION_ID); otherwise it is the newest session the prompt
 * hook saw in this project folder, which with two sessions open in one folder may be the other
 * one (a known limit). A set from a session that isn't the folder's current one is refused:
 * the tool has no way to know which of two sessions its caller is without the id.
 * The tool is an agent's call, so it may only tighten (read-only, part-by-part) and its record says source "tool". It never relaxes, replaces or
 * clears a mode the user set (source "user", the typed command) or one noticed in the user's own
 * words (source "detected"): it can only add tightening modes to those. nonstop, loop, parallel,
 * commit-each and ship, and `off` over a user's mode, are the user's own mode command.
 */
export function modeTool(args, { cwd, session: caller = null, root = adRoot(), now = Date.now() } = {}) {
  const current = currentSession(cwd, { root });
  const session = caller || current;
  if (!session) return "No session recorded for this project yet: the prompt hook sets one on the next prompt (work mode: auto).";
  const before = readMode(session, { root });
  if ((args.action ?? "get") === "get" || !args.mode) return statusLine(before.modes, { source: before.source, added: before.toolModes });
  if (caller && current && caller !== current) return "Work mode unchanged: another session is the current one in this folder, so this session's tool call can't set it. Set it with the mode command in the session you mean.";
  const p = parseModeArgs(args.mode);
  if (p.action === "set" && !p.modes.length) return `Unknown work mode ${p.bad.join(", ")}. Modes: ${MODE_NAMES.join(", ")}, or off.`;
  const own = `only the user's own mode command can do that (${PRODUCT.displayName}: ${label(before.modes)} stays)`;
  const theirs = before.modes.length > 0 && before.source !== "tool";
  if (p.action === "off") {
    if (theirs) return `Work mode stays ${label(before.modes)}: it was set by ${before.source === "detected" ? "your own words" : "the user"}; ${own}.`;
    writeMode(session, [], "tool", { root, now });
    return statusLine([]);
  }
  const loosening = p.modes.filter((m) => !TIGHTENING.includes(m));
  if (loosening.length) return `Work mode stays ${label(before.modes)}: ${loosening.join(", ")} would loosen it; ${own}. The tool may set ${TIGHTENING.join(", ")}.`;
  const c = combine(theirs ? [...before.modes, ...p.modes] : p.modes);
  // Adding to the user's mode keeps their source (a tool call never relaxes or replaces it), and the modes the tool added are
  // recorded as the tool's own: they print as "the agent added", never as "set by you".
  const added = theirs ? [...before.toolModes, ...p.modes.filter((m) => !before.modes.includes(m))].filter((m) => c.modes.includes(m)) : [];
  writeMode(session, c.modes, theirs ? before.source : "tool", { root, now, toolModes: added });
  return statusLine(c.modes, { source: theirs ? before.source : "tool", note: c.note, added });
}
