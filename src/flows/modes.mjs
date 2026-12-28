// Work modes x presets: each preset declares a default work mode, reads the
// session's mode and runs on the stricter of the two. Pure: the session's mode comes in as a
// value (hooks/work-mode.mjs readSessionMode, the read the memory_mode tool answers from).
//
// Three rules, each guarded by a mutation check (scripts/flows-modes-mutation.mjs):
//   user-set only: a session mode acts only when its source is "user" (the user's command or
//     their own tool call). A mode noticed in a prompt (source "detected") is a suggestion.
//   stricter wins: preset default, session mode and the run's override are merged by
//     work-mode.mjs strictest(); none of them can loosen another, and read-only beats all.
//   the override is one word, for one run: it is never written to the session's mode, so it
//     ends with the run.
// "workspace" is flows' own word for where a run's edits go (its own git worktree, or in place).
// A work mode is something else, and the two words are never swapped.

import { HARD_RULE, MODE_NAMES, SOURCES, STRICTNESS, TIGHTENING, combinedMeaning, isTightening, label, strictest } from "../work-mode-core.mjs";

/**
 * Per preset: `modes`, the default it runs in from start to end, and `rule`, the sentence the preset carries. No default makes a
 * run wait for the user: a typed preset runs to its end. Planned presets (session, status-snapshot) are listed so the table stays
 * one place; they have no text yet.
 */
export const PRESET_MODES = Object.freeze({
  build: { modes: [], rule: "" },
  iterate: { modes: ["loop"], rule: "The exit bar is the stop condition. A loop is never a permission to commit." },
  critique: { modes: ["read-only"], rule: "It reports only; --fix is the user's own word to fix what it confirmed." },
  parallel: { modes: ["parallel"], rule: "The parts only edit; the run makes no commit." },
  fix: { modes: [], rule: "" },
  project: { modes: ["part-by-part"], rule: "commit-each applies only when the user asked for commits; this package makes no git write." },
  "ship-it": { modes: ["ship"], rule: "The user's request is the permission and its limit: push only if they said push, deploy only if they said deploy or live, and name each one before it runs." },
  "server-change": { modes: [], rule: "Read the live state first, then change one thing at a time and check it." },
  tidy: { modes: [], rule: "List what it will tidy, then do it; a deletion follows the user's own rules." },
  "audit-sweep": { modes: ["part-by-part"], rule: "One concern per part; commit-each only when the user asked for commits." },
  "figma-page": { modes: ["part-by-part"], rule: "One section per part." },
  refactor: { modes: [], rule: "" },
  "ui-build": { modes: [], rule: "" },
  session: { modes: ["read-only"], rule: "Planned preset.", planned: true },
  "status-snapshot": { modes: ["read-only"], rule: "Planned preset.", planned: true },
});

/** The presets the work-mode text is rendered into (every preset that ships). */
export const MODE_PRESETS = Object.freeze(Object.keys(PRESET_MODES).filter((p) => !PRESET_MODES[p].planned));
/** The six core presets, whose facts block carries the session's mode. */
export const CORE_PRESETS = Object.freeze(["build", "iterate", "critique", "parallel", "fix", "project"]);

/** Strictest first, as the presets print it. */
export const STRICTNESS_ORDER = Object.freeze(MODE_NAMES.filter((m) => m !== "auto").sort((a, b) => STRICTNESS[b] - STRICTNESS[a] || MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b)));

/** The order as prose: strictest first, equal ranks together, add-ons last. */
export const strictnessText = () => {
  const ranks = [...new Set(STRICTNESS_ORDER.map((m) => STRICTNESS[m]))].filter((n) => n > 0);
  const groups = ranks.map((n) => STRICTNESS_ORDER.filter((m) => STRICTNESS[m] === n));
  const say = (g) => (g.length === 1 ? g[0] : `${g.slice(0, -1).join(", ")} and ${g[g.length - 1]} (equal)`);
  const addons = STRICTNESS_ORDER.filter((m) => STRICTNESS[m] === 0);
  return `${groups.map(say).join(" > ")}; ${addons.join(" and ")} hold nothing back`;
};

const ORIGIN = Object.freeze({ default: "the preset default", session: "your session setting", tool: "a tool call in this session", override: "this run's override" });
const joined = (modes) => (modes.length ? modes.join("+") : "auto");

/**
 * A one-word override must be a mode that only narrows the run (read-only, part-by-part).
 * commit-each and ship say "the user asked to commit or push", and nonstop says "never wait": a word an agent could put in the arguments must never claim those.
 */
export const isOverrideWord = (w) => typeof w === "string" && isTightening(w);

/** Why a word is no override: "unknown" (no such mode) or "not-tightening" (commit-each, ship, nonstop, loop, parallel, auto). */
export const overrideRefusal = (w) => (typeof w === "string" && w !== "" && !isOverrideWord(w) ? (MODE_NAMES.includes(w) ? "not-tightening" : "unknown") : null);

/**
 * The first word of a preset's arguments as a one-word override: `mode:<name>`.
 * → { override: name|null, rest: the arguments without it, ignored: the word when it is no override, why }
 */
export function parseOverride(args) {
  const m = /^\s*mode:([A-Za-z-]{1,20})(?:\s+|$)/.exec(String(args ?? ""));
  if (!m) return { override: null, rest: String(args ?? ""), ignored: null, why: null };
  const rest = String(args).slice(m[0].length);
  const word = m[1].toLowerCase();
  return isOverrideWord(word) ? { override: word, rest, ignored: null, why: null } : { override: null, rest, ignored: word, why: overrideRefusal(word) };
}

/**
 * Which origin a mode in the result is credited to: the user's own words (override, then
 * session, then a tool call) before the preset's default.
 */
function originOf(mode, { session, tool, override }) {
  if (override.includes(mode)) return "override";
  if (session.includes(mode)) return "session";
  if (tool.includes(mode)) return "tool";
  return "default";
}

/**
 * The mode a preset runs in.
 * @param {{ preset: string,
 *   session?: { modes: string[], source: "user"|"tool"|"detected"|"none", readable?: boolean },
 *   override?: string|null, readable?: boolean }} o
 *   session: what readSessionMode returned. readable: false is the skill-only fallback leg (no
 *   facts block and no tool): the session's mode is unknown and the preset runs on its default.
 *   Only source "user" is acted on in full. A mode set through the tool (source "tool") counts
 *   when it only tightens and is otherwise a suggestion; a detected one is always a suggestion.
 * @returns {{ preset, modes: string[], label: string, origin: Record<string,string>, dropped: {mode, why}[], suggestion: string[]|null, read: boolean,
 *   overrideIgnored: "unknown"|"not-tightening"|null, line: string, suggestionLine: string|null }}
 */
export function resolveRunMode({ preset, session = { modes: [], source: "none" }, override = null, readable = true } = {}) {
  const def = PRESET_MODES[preset];
  if (!def) throw new Error(`no work-mode default for preset ${preset}`);
  const read = readable !== false && session?.readable !== false;
  const source = SOURCES.includes(session?.source) ? session.source : "none";
  const known = (list) => (Array.isArray(list) ? list.filter((m) => MODE_NAMES.includes(m) && m !== "auto") : []);
  // Only a mode the user set is acted on in full; a tool call's mode only when it tightens.
  const sessionModes = read ? known(session.modes) : [];
  const acted = source === "user" ? sessionModes : [];
  const tool = source === "tool" ? sessionModes.filter(isTightening) : [];
  const toSuggest = source === "detected" ? sessionModes : source === "tool" ? sessionModes.filter((m) => !isTightening(m)) : [];
  const suggestion = toSuggest.length ? toSuggest : null;
  const ov = isOverrideWord(override) ? [override] : [];
  const { modes, dropped } = strictest([...def.modes, ...acted, ...tool, ...ov]);
  const origin = Object.fromEntries(modes.map((m) => [m, originOf(m, { session: acted, tool, override: ov })]));
  const res = { preset, modes, label: label(modes), origin, dropped, suggestion, read, overrideIgnored: overrideRefusal(override), line: "", suggestionLine: null };
  res.line = modeLine(res);
  res.suggestionLine = suggestion ? `Suggestion: ${source === "tool" ? "a tool call set" : "your words sounded like"} ${label(suggestion)}; it is not applied. Set it with the memory plugin's mode command to apply it.` : null;
  return res;
}

/** The first line of a preset's run: the active mode and where it came from. Enumerated words only. */
export function modeLine(r) {
  const origins = [...new Set(r.modes.map((m) => r.origin[m]))];
  const from = !r.modes.length
    ? "no preset default and no mode set by you"
    : origins.length === 1 ? `from ${ORIGIN[origins[0]]}` : r.modes.map((m) => `${m} from ${ORIGIN[r.origin[m]]}`).join(", ");
  const notes = [];
  if (r.dropped.length) notes.push(`${r.dropped.map((d) => d.mode).join(" and ")} dropped, the stricter mode wins`);
  if (!r.read) notes.push("the session's mode was not read");
  if (r.overrideIgnored === "unknown") notes.push("an unknown override word was ignored");
  if (r.overrideIgnored === "not-tightening") notes.push("the override word was not applied, an override only tightens and is never commit-each, ship or nonstop");
  return `Mode: ${r.label} (${[from, ...notes].join("; ")})`;
}

/** What the facts block carries: short rows, enumerated tokens only (context.mjs checks them). */
export function contextRows({ preset, session, override = null }) {
  const r = resolveRunMode({ preset, session, override, readable: session?.readable !== false });
  const src = SOURCES.includes(session?.source) ? session.source : "none";
  const rows = [`work-mode: session=${joined(session?.modes ?? [])} source=${src} read=${session?.readable === false ? "no" : "yes"} scope=${session?.scope === "session" ? "session" : "folder"}`, `work-mode-line: ${r.line}`];
  if (r.suggestion) rows.push(`work-mode-suggest: ${joined(r.suggestion)}`);
  if (override) rows.push(`work-mode-override: ${r.overrideIgnored ? "refused" : override}`);
  return rows;
}

/** The pattern every work-mode row must match (a subset of what LINE_PATTERNS accepts). */
export const MODE_ROW_PATTERNS = Object.freeze([
  new RegExp(`^work-mode: session=(?:auto|[a-z-]+(?:\\+[a-z-]+){0,4}) source=(?:user|tool|detected|none) read=(?:yes|no) scope=(?:session|folder)$`),
  /^work-mode-line: Mode: [a-z+ -]{1,120} \([a-z+ ,;'-]{1,400}\)$/,
  /^work-mode-suggest: [a-z-]+(?:\+[a-z-]+){0,4}$/,
  /^work-mode-override: (?:refused|read-only|part-by-part)$/,
]);

/** The variables the work-mode partial (flows/parts/mode.md) and the pack presets read. */
export function modeVars(preset, { overrideCommand = "" } = {}) {
  const def = PRESET_MODES[preset];
  if (!def) throw new Error(`no work-mode default for preset ${preset}`);
  return {
    "mode-default": label(def.modes),
    "mode-rule": def.rule ? ` ${def.rule}` : "", // with its own leading space: a preset with no rule ends at the full stop
    "mode-order": strictnessText(),
    "mode-hard-rule": HARD_RULE,
    "mode-override-words": TIGHTENING.join(", "),
    "override-command": overrideCommand,
    "mode-combined": combinedMeaning(["part-by-part", "commit-each"]),
  };
}

/**
 * The work-mode section a pack preset carries (packs have no facts block and no workflow, so the
 * preset reads the session's mode itself, through the memory_mode tool).
 */
export function packModeBlock(preset) {
  const v = modeVars(preset);
  const lines = [
    "## Work mode (read first)",
    "",
    `This recipe's default work mode: ${v["mode-default"]}.${v["mode-rule"]}`,
    "",
    `Call the \`memory_mode\` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, name it in one line, do not act on it and go on. A mode it says was "set by the agent" counts only if it holds you back more (${TIGHTENING.join(", ")}); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.`,
    "",
    `The stricter mode wins (strictest first: ${v["mode-order"]}). The default never loosens a mode the user set, and a mode the user set never loosens the default.`,
    "",
    "Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.",
    "",
    `One-word override: when the arguments start with \`mode:<name>\` and <name> is one of ${TIGHTENING.join(", ")}, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.`,
    "",
    v["mode-hard-rule"],
    "",
  ];
  return lines.join("\n");
}
