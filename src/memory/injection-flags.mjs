// The injection screen's reasons for a text: at submit for a wrap-up proposal (wrapup/screen.mjs), when it is read for a stored
// note or fact (render-safe.mjs). A leaf: the store's own readers use it, and background jobs load those.

import { screenPrompt, FLAG_PHRASES } from "./prompt-screen.mjs";
import { screenLearning } from "../digest/sanitize.mjs";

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
