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
/** The only argument an approve takes: the plan's approve code, 10 or more hex digits (shown as two groups of 5 with a dash; the dash is optional). */
export const CODE_RE = /^[0-9a-f]{10,64}$/;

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

const codeOf = (arg) => {
  const c = String(arg).toLowerCase().replace(/^([0-9a-f]{5})-/, "$1");
  return CODE_RE.test(c) ? c : null;
};

/** The approve command's code (lower case, no dash) when the line is exactly `approve <code>`; otherwise null. */
export function approveCode(cmd) {
  if (!cmd || cmd.verb !== "approve" || cmd.args.length !== 1) return null;
  return codeOf(cmd.args[0]);
}

/** The typed waiver of the review (PL2): `approve <code> no-review`, exactly. */
export const WAIVER_WORD = "no-review";

/** → { code, waiver } for `approve <code>` or `approve <code> no-review`; otherwise null. */
export function approveRequest(cmd) {
  if (!cmd || cmd.verb !== "approve") return null;
  if (cmd.args.length === 1) {
    const code = codeOf(cmd.args[0]);
    return code ? { code, waiver: false } : null;
  }
  if (cmd.args.length === 2 && cmd.args[1].toLowerCase() === WAIVER_WORD) {
    const code = codeOf(cmd.args[0]);
    return code ? { code, waiver: true } : null;
  }
  return null;
}
