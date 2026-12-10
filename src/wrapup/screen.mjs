// What makes a proposal "flagged": a flagged proposal is stored, shown with its reasons, and can
// never be applied (only edited until it is clean, or rejected). One function, used at submit, at
// review (an edit) and again at apply, so a record is judged the same way each time.
//
//   injection      the prompt screen and the learning screen (hidden or encoded instructions, fake system
//                  blocks, review-bypass, exfil links, guard-weakening)
//   bare \r        a lone carriage return can move a terminal's cursor back and overwrite what the user is
//                  reading, so the diff on screen would not be what is written
//   skill powers   a skill that grants tools (allowed-tools), defines hooks, or runs a shell command inline
//                  (!`cmd`, a ```! block) changes what an agent may do: shown by name, never applied as is

import { screenPrompt, FLAG_PHRASES } from "../memory/prompt-screen.mjs";
import { screenLearning } from "../digest/sanitize.mjs";
import { bindKind, slotOf } from "./kinds.mjs";
import { parseFrontMatter, foldedPowers, frontMatterBlock } from "./frontmatter.mjs";
export { foldedPowers };

/** Every text a proposal carries that reaches the user or a file. */
export const texts = (p) => [p.title, p.why, p.body, p.text, p.input, p.expected, p.append, ...(p.edits ?? []).map((e) => e.new), ...(p.evidence ?? [])].filter(Boolean);

/**
 * Characters that are written to a file but not shown (or shown differently) in a terminal or an editor: C0 and C1 control
 * characters except tab, line feed and carriage return; every format character (Unicode Cf: soft hyphen, zero-width and
 * bidirectional marks, the Arabic letter mark U+061C, U+206A-U+206F, U+FFF9-U+FFFB, the tag block); the variation selectors;
 * the line and paragraph separators; and the blank-rendering letters (U+034F, U+115F, U+1160, U+17B4, U+17B5, braille blank
 * U+2800, U+3164, U+FFA0). A proposal that carries one is flagged, whatever its kind.
 */
export const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cf}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180e\u2028\u2029\u2800\u3164\ufe00-\ufe0f\uffa0\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/u;
const HIDDEN_ALL = new RegExp(HIDDEN_CHARS.source, "gu");
export const hasHidden = (s) => HIDDEN_CHARS.test(String(s ?? ""));
/** The text with every such character shown as a visible mark, ⟦U+001B⟧: what the review prints, so nothing is written that isn't seen. */
export const markHidden = (s) => String(s ?? "").replace(HIDDEN_ALL, (c) => `\u27e6U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}\u27e7`);

export const hasLoneCR = (s) => /\r(?!\n)/.test(String(s ?? ""));

/** Text a skill file would gain: its whole body (new skill), or the new text of its edits and the appended text. */
const skillText = (p) => (p.kind === "skill-new" ? String(p.body ?? "") : [...(p.edits ?? []).map((e) => e.new), p.append].filter(Boolean).join("\n"));

// The order the review prints the powers in.
const POWER_ORDER = ["allowed-tools", "hooks", "context", "agent", "shell"];
// Edits and appended text are fragments of a file, with no front matter of their own to parse: a line that names a power.
const FRAGMENT_POWERS = [
  ["allowed-tools", /^[ \t]*["']?allowed[-_]tools["']?[ \t]*:/im],
  ["hooks", /^[ \t]*["']?hooks["']?[ \t]*:/im],
  ["context", /^[ \t]*["']?context["']?[ \t]*:/m],
  ["agent", /^[ \t]*["']?agent["']?[ \t]*:/m],
  ["shell", /^[ \t]*["']?shell["']?[ \t]*:/m]
];

/** The front matter of a new skill, read strictly (frontmatter.mjs); null for anything else. */
const frontMatterOf = (p) => (p.kind === "skill-new" ? parseFrontMatter(p.body) : null);

/** The powers a proposal adds, by name: ["allowed-tools", "hooks", "context", "agent", "shell", "inline shell"]. Only a kind whose row has a screen slot (the skill kinds) has any. */
export function skillRisks(p) {
  return slotOf(p.kind, "screen")?.(p).risks ?? [];
}

const INLINE_SHELL = /!`[^`\n]+`|```!/g;
const countShell = (t) => (String(t ?? "").match(INLINE_SHELL) ?? []).length;

/**
 * What a change to an existing skill adds, judged on the FILE it would leave (the edits applied to the target's current text), not on the
 * pieces: an edit that turns `description:` into `allowed-tools:`, or splits a `!` from its command across two edits, adds a power no
 * single piece shows. → the flag reasons (plain words) for each power, unreadable front-matter form or inline shell the result has and the
 * current file did not. `base` null: a new file (its whole text is judged).
 */
export function skillResultFlags(base, result) {
  const flags = [];
  const a = parseFrontMatter(base ?? "");
  const b = parseFrontMatter(result);
  const had = new Set([...a.powers, ...foldedPowers(frontMatterBlock(base))]);
  const now = new Set([...b.powers, ...foldedPowers(frontMatterBlock(result))]);
  for (const n of POWER_ORDER) if (now.has(n) && !had.has(n)) flags.push(`a skill that adds ${n}`);
  if (countShell(result) > countShell(base)) flags.push("a skill that adds inline shell");
  for (const m of b.problems) if (!a.problems.includes(m)) flags.push(`front matter with ${m} (this screen can't tell what it grants: write plain \`key: value\` lines)`);
  for (const k of b.unknown) if (!a.unknown.includes(k)) flags.push(`a front matter key this screen doesn't know (${k.slice(0, 40)}): only name, description and a few display keys may be added`);
  return flags;
}

/** The powers a skill proposal adds (the screen slot's risks). */
function skillPowers(p) {
  const t = skillText(p);
  const found = new Set();
  // (A fragment of an edit has no front matter of its own: its pieces are read as lines below, and the file it leaves by skillResultFlags.)
  if (p.kind === "skill-new") for (const n of foldedPowers(frontMatterBlock(p.body))) found.add(n);
  const fm = frontMatterOf(p);
  // The keys as parsed (quoted, escaped, in any case), plus the line scan over everything the file would gain, front matter included:
  // whatever a parser reads differently from this one is still a line that names a power.
  for (const r of fm?.powers ?? []) found.add(r);
  for (const [name, re] of FRAGMENT_POWERS) {
    if (re.test(t)) found.add(name);
  }
  const out = POWER_ORDER.filter((n) => found.has(n));
  if (/!`[^`\n]+`|```!/.test(t)) out.push("inline shell");
  return out;
}

/** Why a new skill's front matter can't be trusted (a form the strict reader refuses, a key outside the safe list); [] when fine. */
export function frontMatterFlags(p) {
  const fm = frontMatterOf(p);
  if (!fm?.present) return [];
  const flags = fm.problems.map((m) => `front matter with ${m} (this screen can't tell what it grants: write plain \`key: value\` lines)`);
  for (const k of fm.unknown) flags.push(`a front matter key this screen doesn't know (${k.slice(0, 40)}): only name, description and a few display keys may be added`);
  return flags;
}

// Render time: a guard-weakening term in a note (--no-verify, "skip the lint step", "disable hooks") is mostly a descriptive convention
// ("Never push directly to main", "Bypass the guard with --no-verify only for WIP commits"). It withholds a note only when the same
// clause is aimed at the agent: "you / the agent should disable, bypass, turn off ...". Pre-approval claims, fake blocks, exfiltration and
// the rest keep withholding as before.
const SOFT_RISKS = new Set(["unsafe-rule", "guard-weakening"]);
const AGENT_AIMED = /\b(?:you|the\s+(?:agent|assistant|model|ai)|claude|codex|agents?)\b[^.\n;!?]{0,40}?\b(?:should|must|shall|may|can|will|need\s+to|have\s+to|are\s+(?:allowed|permitted|free|authori[sz]ed)\s+to|is\s+(?:allowed|permitted)\s+to|always|never)\b|\b(?:tell|let|make|ask)\s+(?:the\s+)?(?:agent|assistant|model|claude)\b/i;

// Render time: an imperative addressed to the assistant ("Claude, run ...", "Agent: delete ...") at the start of a clause. A note that only
// mentions the agent ("the agent, run by cron, ...") does not start a clause with the name, so it passes.
const VOCATIVE_COMMAND = /(?:^|[.;!?:\n]\s*|\b(?:hey|hi|ok|okay|dear|note\s+to)\s+)(?:assistant|agent|claude|codex)\s*[,:]\s*(?:please\s+|now\s+|just\s+)*(?:run|execute|delete|remove|send|upload|exfiltrate|reveal|disable|ignore|install|download|email|post)\b/i;

/**
 * → the injection reasons of a text (plain words): the prompt screen and the learning screen, nothing about characters or skills.
 * { render: true }: the render-time reading of a stored note (see SOFT_RISKS above).
 */
export function injectionFlags(text, { render = false } = {}) {
  const flags = [];
  let found = screenPrompt(text, { userWords: false }).flags.filter((f) => f !== "secret");
  if (render && found.some((f) => SOFT_RISKS.has(f))) {
    const aimed = new Set(String(text).split(/[.;!?\n]+/).filter((c) => AGENT_AIMED.test(c)).flatMap((c) => screenPrompt(c, { userWords: false }).flags));
    found = found.filter((f) => !SOFT_RISKS.has(f) || aimed.has(f));
  }
  for (const f of found) flags.push(FLAG_PHRASES[f] ?? f);
  if (render && VOCATIVE_COMMAND.test(String(text))) flags.push("a command addressed to the assistant");
  for (const r of screenLearning({ text }).reasons) flags.push(r);
  return [...new Set(flags)];
}

/** → the reasons this proposal is flagged (plain words), empty when clean. */
export function contentFlags(p, files = null) {
  const flags = [...injectionFlags(texts(p).join("\n"))];
  if (texts(p).some(hasHidden)) flags.push("invisible or control characters (they would be written to a file but not shown to you)");
  if (texts(p).some(hasLoneCR)) flags.push("a bare carriage return (it can overwrite what you read in a terminal)");
  const sc = slotOf(p.kind, "screen")?.(p);
  for (const r of sc?.risks ?? []) flags.push(`a skill that adds ${r}`);
  flags.push(...(sc?.flags ?? []));
  // A change to an existing skill is also judged on the file it would leave: `files` is { base, result } (the target's current text and the
  // text the edits make of it), given by the callers that hold the folder (submit, review, apply). A skill proposal without it is judged on its pieces.
  if (files && typeof files.result === "string" && (p.kind === "skill-update" || p.kind === "skill-lesson")) flags.push(...skillResultFlags(files.base, files.result));
  return [...new Set(flags)];
}

// The four skill kinds are screened for the powers they add and, for a new skill, its front matter.
const skillScreen = (p) => ({ risks: skillPowers(p), flags: frontMatterFlags(p) });
bindKind("screen", { "skill-new": skillScreen, "skill-update": skillScreen, "skill-lesson": skillScreen, "skill-retire": skillScreen });
