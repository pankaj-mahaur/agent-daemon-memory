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
import { KINDS } from "./kinds.mjs";

/** Every text a proposal carries that reaches the user or a file. */
export const texts = (p) => [p.title, p.why, p.body, p.text, p.input, p.expected, p.append, ...(p.edits ?? []).map((e) => e.new), ...(p.evidence ?? [])].filter(Boolean);

/**
 * Characters that are written to a file but not shown (or shown differently) in a terminal or an editor: C0 and C1 control
 * characters except tab, line feed and carriage return, the variation selector U+FE0F, the Mongolian vowel separator U+180E,
 * zero-width and bidirectional marks, and the tag block. A proposal that carries one is flagged, whatever its kind.
 */
export const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u180e\ufe0f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
const HIDDEN_ALL = new RegExp(HIDDEN_CHARS.source, "gu");
export const hasHidden = (s) => HIDDEN_CHARS.test(String(s ?? ""));
/** The text with every such character shown as a visible mark, ⟦U+001B⟧: what the review prints, so nothing is written that isn't seen. */
export const markHidden = (s) => String(s ?? "").replace(HIDDEN_ALL, (c) => `\u27e6U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}\u27e7`);

export const hasLoneCR = (s) => /\r(?!\n)/.test(String(s ?? ""));

/** Text a skill file would gain: its whole body (new skill), or the new text of its edits and the appended text. */
const skillText = (p) => (p.kind === "skill-new" ? String(p.body ?? "") : [...(p.edits ?? []).map((e) => e.new), p.append].filter(Boolean).join("\n"));

/** The powers a skill proposal adds, by name: ["allowed-tools", "hooks", "inline shell"]. */
export function skillRisks(p) {
  if (KINDS[p.kind]?.family !== "skill") return [];
  const t = skillText(p);
  const out = [];
  if (/^\s*allowed[-_]tools\s*:/im.test(t)) out.push("allowed-tools");
  if (/^\s*hooks\s*:/im.test(t)) out.push("hooks");
  if (/!`[^`\n]+`|```!/.test(t)) out.push("inline shell");
  return out;
}

/** → the reasons this proposal is flagged (plain words), empty when clean. */
export function contentFlags(p) {
  const flags = [];
  const joined = texts(p).join("\n");
  for (const f of screenPrompt(joined, { userWords: false }).flags) if (f !== "secret") flags.push(FLAG_PHRASES[f] ?? f);
  for (const r of screenLearning({ text: joined }).reasons) flags.push(r);
  if (texts(p).some(hasHidden)) flags.push("invisible or control characters (they would be written to a file but not shown to you)");
  if (texts(p).some(hasLoneCR)) flags.push("a bare carriage return (it can overwrite what you read in a terminal)");
  for (const r of skillRisks(p)) flags.push(`a skill that adds ${r}`);
  return [...new Set(flags)];
}
