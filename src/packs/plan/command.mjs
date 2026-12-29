// The typed plan command, parsed. Pure: the prompt hook's match reads it, so a typed plan line is never captured as a correction.
//   Claude Code  /agent-daemon-memory:plan <verb> [arg]
//   Codex        $agent-daemon-memory-plan <verb> [arg]
// The short /plan is Claude Code's own command, so it is never ours.

import { PRODUCT } from "../../product.mjs";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FORMS = {
  claude: new RegExp(`^\\s*/${esc(PRODUCT.plugin)}:plan(?=\\s|$)`),
  codex: new RegExp(`^\\s*\\$${esc(PRODUCT.package)}-plan(?=\\s|$)`),
};

/**
 * → { verb, arg, args } for a typed plan command, or null for any other prompt. `verb` is lower-case ("" when none);
 * `arg` is the rest of the line after the verb, trimmed; `args` is that rest split on whitespace.
 */
export function parsePlanCommand(prompt, host) {
  if (typeof prompt !== "string") return null;
  const form = FORMS[host];
  const m = form?.exec(prompt);
  if (!m) return null;
  const rest = prompt.slice(m[0].length).trim();
  const [first = "", ...more] = rest.split(/\s+/).filter(Boolean);
  const verb = first.toLowerCase();
  return { verb, arg: rest.slice(first.length).trim(), args: more };
}

/** What the agent is told when the user types a verb an older version had. */
export const RETIRED_VERBS = Object.freeze({
  approve: "Plans need no approval any more: nothing was waiting for it. Carry on with the plan.",
  snooze: "There is no plan nudge any more, so there is nothing to snooze. Carry on with the work.",
});
