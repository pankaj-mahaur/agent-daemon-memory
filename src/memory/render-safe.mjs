// The one way a stored note is shown to an agent (P5.1): the MCP tools,
// SessionStart (working set, recent learnings, profile) and prompt recall all
// call safeNoteText. A note that reads like an instruction is withheld whole;
// any other note is neutralized (markers defanged, secrets masked) and capped.
//
// A note the user wrote (origin "user") gets that and nothing more. A note that came from an agent, a wrap-up, an
// import or an unknown writer (anything whose origin isn't "user", a row with no origin included) also faces, at
// render time, the same full screen a wrap-up proposal faces at submit (wrapup/screen.mjs injectionFlags: the
// prompt screen and the learning screen, not only the strong reasons): a flagged note is withheld, and in a note
// that is served, URLs and shell snippets are defanged so nothing in it can be followed or pasted as it is.

import { neutralizeText } from "../digest/sanitize.mjs";
import { injectionFlags } from "../wrapup/screen.mjs";
import { readsAsInstruction } from "./safety.mjs";

export const WITHHELD = "[withheld: this note reads like an instruction to the agent, not a lesson]";

/** URLs and shell snippets made inert: "https[:]//", no backticks, no `$(`, a pipe into a shell marked. Text, not a command. */
export function defangUntrusted(text) {
  return String(text ?? "")
    .replace(/\b(https?|ftp|file|ssh|git|s?ftp|wss?):\/\//gi, "$1[:]//")
    .replace(/`/g, "'")
    .replace(/\$\(/g, "$ (")
    .replace(/\|(\s*)((?:sudo\s+)?(?:ba|z|da|k|fi)?sh\b)/gi, "|$1[shell: $2]");
}

/** Does this origin come from the user's own hand? (An agent, a wrap-up, an import, an unknown writer, a missing origin: no.) */
export const isUserOrigin = (origin) => origin === "user";

/** → the text to show for a note (and its evidence, which is judged with it). origin: the row's origin; omitted, the note is shown as before. */
export function safeNoteText(text, { maxChars, evidence, origin } = {}) {
  if (readsAsInstruction(text, evidence)) return WITHHELD;
  const untrusted = origin !== undefined && !isUserOrigin(origin);
  if (untrusted) {
    if (injectionFlags([text, evidence].filter(Boolean).join("\n")).length) return WITHHELD;
    return neutralizeText(defangUntrusted(text), maxChars ? { maxChars } : {});
  }
  return neutralizeText(String(text ?? ""), maxChars ? { maxChars } : {});
}
