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
import { findSecrets } from "../security/secret-patterns.mjs";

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

/**
 * Why a note is withheld from an agent, in plain words; null when it is shown. The same judgement safeNoteText makes.
 * origin: the row's origin; only "user" skips the full screen (an undefined origin is untrusted, never assumed to be the user's).
 */
export function withheldReason(text, { evidence, origin } = {}) {
  if (readsAsInstruction(text, evidence)) return "it reads like an instruction to the agent";
  // Writers redact secrets; a row an older version or another writer left with one is never shown.
  if (findSecrets([text, evidence].filter(Boolean).join("\n")).length) return "it holds what looks like a secret";
  if (isUserOrigin(origin)) return null;
  const flags = injectionFlags([text, evidence].filter(Boolean).join("\n"), { render: true });
  return flags.length ? flags[0] : null;
}

/**
 * → the text to show for a note (and its evidence, which is judged with it). origin: the row's origin. A note whose origin is
 * "user" is neutralized and capped; any other (an undefined one too) also faces the full screen and is defanged. Text the caller
 * knows is the user's own passes origin: "user" (the opt-out).
 */
export function safeNoteText(text, { maxChars, evidence, origin } = {}) {
  if (withheldReason(text, { evidence, origin }) !== null) return WITHHELD;
  const clean = isUserOrigin(origin) ? String(text ?? "") : defangUntrusted(text);
  return neutralizeText(clean, maxChars ? { maxChars } : {});
}

/**
 * The neutralizer for representationToMarkdown: each profile line is screened by who wrote it (profile.origins, from the rows). A line
 * the profile can't place ("avoid: <text>" is placed by its text) is untrusted.
 */
export function profileNeutralizer(profile, { maxChars } = {}) {
  const origins = profile?.origins ?? {};
  return (t) => {
    const bare = String(t).replace(/^avoid: /, "");
    return safeNoteText(t, { maxChars, origin: origins[t] ?? origins[bare] });
  };
}
