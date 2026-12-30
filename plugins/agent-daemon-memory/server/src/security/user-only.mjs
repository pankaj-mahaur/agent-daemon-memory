// The shared gate for the user's own settings: the verbs that loosen one (`protect off`, `verify config guard=off`,
// `packs config evolve.log=snippets`, registering another ad root). No dialog and no typed code: the user's own terminal just runs
// the verb. An agent's shell gets one line and nothing changes, so an agent working alone goes on without waiting:
//
//   1. the agent-shell marker (AD_TOOL_SHELL=1) is not set;
//   2. a real terminal is on stdin and stdout;
//   3. no known coding agent runs above this process (memory/ancestry.mjs).
//
//   userOnlyRefusal({ env, isTTY, ancestry })  → null, or the refusal line
//   userOnlyConfirm({ env, isTTY, ancestry })  → { ok: true, proof } | { ok: false, text }   (the proof the settings writers take)
//   isUserOnlyProof(proof)                     → was it issued by userOnlyConfirm in this process?
//   yesNo({ question, yes, ask })              → true for a y (or --yes); for the few steps that ask before going on
//
// It is a gate against accidents, no sandbox: an agent with a terminal of its own is outside it.
// Test stand-ins (isTTY, ancestry) count only under node's test runner, as the review token's do.

import { agentShell, realTTY, seam } from "../memory/gate-env.mjs";
import { probeAncestry } from "../memory/ancestry.mjs";
import { isUserOnlyProof, issueProof } from "./user-proof.mjs";

export { isUserOnlyProof };

const GO_ON = "Nothing changed; carry on without it.";
export const USER_ONLY_TEXTS = Object.freeze({
  toolShell: `this setting is the user's, and this is the agent's own shell. ${GO_ON}`,
  noTty: `this setting is the user's: it needs their own interactive terminal. ${GO_ON}`,
  agent: (a) => `this setting is the user's, and this shell runs under ${a}. ${GO_ON}`,
});

/** → null (the user's own terminal), or the refusal line. */
export function userOnlyRefusal({ env = process.env, isTTY, ancestry } = {}) {
  if (agentShell(env)) return USER_ONLY_TEXTS.toolShell;
  if (!seam(isTTY, realTTY)()) return USER_ONLY_TEXTS.noTty;
  const found = seam(ancestry, probeAncestry)();
  return found?.verdict === "agent" ? USER_ONLY_TEXTS.agent(found.agent ?? "an agent") : null;
}

/** The refusals above, and the proof a loosening writer takes. */
export async function userOnlyConfirm(o = {}) {
  const refused = userOnlyRefusal(o);
  return refused ? { ok: false, text: refused } : { ok: true, proof: issueProof() };
}

/** "nothing changed: <why>" for a refused verb, without saying "nothing changed" twice. */
export function ownTerminalWhy(refused) {
  const why = String(refused ?? "this needs your own terminal").trim();
  return /nothing changed/i.test(why) ? why : `nothing changed: ${why}`;
}

/** One line from this terminal. */
export async function askLine(q) {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(q);
  } finally {
    rl.close();
  }
}

/** One plain question, "… (y/N) ". → true for y or yes, or at once with --yes. */
export async function yesNo({ question, yes = false, ask = askLine }) {
  return yes || /^y(?:es)?$/i.test(String((await ask(`${question} (y/N) `)) ?? "").trim());
}

/** The same for a purge: --yes counts only in the user's own terminal; anywhere else the question is asked, and no answer is a no. */
export const yesToPurge = ({ question, yes = false, ask, env, isTTY, ancestry }) => yesNo({ question, ask, yes: yes === true && userOnlyRefusal({ env, isTTY, ancestry }) === null });
