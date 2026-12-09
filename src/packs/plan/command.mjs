// The typed plan command, parsed. Pure: the prompt hook's match and the approve handler both read it.
//   Claude Code  /agent-daemon-memory:plan <verb> [arg]
//   Codex        $agent-daemon-memory-plan <verb> [arg]
// The short /plan is Claude Code's own command, so it is never ours.

import { PRODUCT } from "../../product.mjs";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FORMS = {
  claude: new RegExp(`^\\s*/${esc(PRODUCT.plugin)}:plan(?=\\s|$)`),
  codex: new RegExp(`^\\s*\\$${esc(PRODUCT.package)}-plan(?=\\s|$)`),
};

export const PLAN_VERBS = Object.freeze(["submit", "status", "approve", "snooze"]);
/** The only argument an approve takes: the first 8 (or more) hex digits of the plan's hash, as the plan shows it. */
export const HASH_PREFIX = /^[0-9a-f]{8,64}$/;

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

/** The approve command's hash prefix when the line is exactly `approve <hash>`; otherwise null. */
export function approveHash(cmd) {
  if (!cmd || cmd.verb !== "approve" || cmd.args.length !== 1) return null;
  const h = cmd.args[0].toLowerCase();
  return HASH_PREFIX.test(h) ? h : null;
}
