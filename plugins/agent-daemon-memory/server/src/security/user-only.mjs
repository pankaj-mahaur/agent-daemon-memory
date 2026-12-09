// The shared gate for the user's own switches: `protect off`, `verify config guard=off|stopcheck=warn|off` and registering
// another ad root. Every loosening takes the same three refusals and then the dialog code:
//
//   1. the agent-shell marker (AD_TOOL_SHELL=1) is not set;
//   2. a real terminal is on stdin and stdout;
//   3. no agent process is above this one: the parent chain is walked (/proc on Linux, ps on macOS, one PowerShell on
//      Windows) and a known coding agent (memory/ancestry.mjs AGENTS), or a node host running one, anywhere above
//      refuses; a chain that can't be read refuses too. The marker is an env var: `env -i` strips it, a pseudo-terminal
//      supplies the terminal; the chain is what neither hides;
//   4. the dialog code: a native dialog shows a code, and the user types it in the terminal (memory/dialog-code.mjs, the
//      mechanism the review token uses for a host it can't vouch for). WHATEVER the ancestry verdict says: an agent can start
//      a terminal of its own (`setsid -f foot`, an already running terminal server) and wait out the "fresh terminal" window,
//      so a "terminal" verdict is no longer a sufficient yes. The code never reaches a command line.
//
//   userOnlyRefusal({ env, isTTY, ancestry })        → null, or the refusal text (1-3: the cheap checks, no dialog)
//   userOnlyConfirm({ env, isTTY, ancestry, ask, out, dialog }) → { ok: true, proof } | { ok: false, text }   (1-4)
//   isUserOnlyProof(proof)                           → was it issued by userOnlyConfirm in this process?
//   agentAncestor({ ancestry })                      → { agent: label|null, determined: boolean, vouched: boolean, why }
//
// Test stand-ins (isTTY, ancestry, dialog) count only under node's test runner, as the review token's do.

import { agentShell, realTTY, seam } from "../memory/gate-env.mjs";
import { probeAncestry } from "../memory/ancestry.mjs";
import { confirmByDialog, DIALOG_TEXTS } from "../memory/dialog-code.mjs";

const VOUCHED = new Set(["terminal", "editor"]);

/** Which agent is above this process, and whether the chain could be read. */
export function agentAncestor({ ancestry } = {}) {
  const found = seam(ancestry, probeAncestry)() ?? { verdict: "unknown", why: "probe-failed" };
  if (found.verdict === "agent") return { agent: found.agent ?? "agent", determined: true, vouched: false };
  return { agent: null, determined: !(found.verdict === "unknown" && ["probe-failed", "no-host"].includes(found.why)), vouched: VOUCHED.has(found.verdict), why: found.why ?? found.verdict };
}

export const USER_ONLY_TEXTS = Object.freeze({
  toolShell: "this is the user's decision and can't run from the agent's own shell: run it yourself in a terminal.",
  noTty: "this needs an interactive terminal (your own, not a script or a pipe).",
  agent: (a) => `this is the user's decision: a ${a} process is above this one, so it isn't your own terminal.`,
  undetermined: "this needs your own terminal, and the process chain above this one couldn't be read to confirm it is.",
});

/** → null (nothing refuses so far), or the refusal text. The dialog code (userOnlyConfirm) still comes after. */
export function userOnlyRefusal({ env = process.env, isTTY, ancestry } = {}) {
  if (agentShell(env)) return USER_ONLY_TEXTS.toolShell;
  if (!seam(isTTY, realTTY)()) return USER_ONLY_TEXTS.noTty;
  const a = agentAncestor({ ancestry });
  if (a.agent) return USER_ONLY_TEXTS.agent(a.agent);
  if (!a.determined) return USER_ONLY_TEXTS.undetermined;
  return null;
}

async function askLine(q) {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(q);
  } finally {
    rl.close();
  }
}

const issued = new WeakSet();

/** Is this a proof userOnlyConfirm issued (in this process)? A loosening writer takes no other. */
export const isUserOnlyProof = (proof) => Boolean(proof && typeof proof === "object" && issued.has(proof));

/**
 * The refusals above, then the dialog code, whatever the ancestry says. → { ok: true, proof } | { ok: false, text }
 * ask(question) reads the typed code (default: this terminal); out(line) says why a dialog is coming.
 */
export async function userOnlyConfirm({ env = process.env, isTTY, ancestry, ask = askLine, out = (l) => console.error(l), dialog } = {}) {
  const refused = userOnlyRefusal({ env, isTTY, ancestry });
  if (refused) return { ok: false, text: refused };
  const found = seam(ancestry, probeAncestry)() ?? { verdict: "unknown", why: "probe-failed" };
  const proved = await seam(dialog, confirmByDialog)({ ask, out, found, warning: DIALOG_TEXTS.loosening });
  if (!proved?.ok) return { ok: false, text: proved?.text ?? "this needs the code from the dialog." };
  const proof = Object.freeze({});
  issued.add(proof);
  return { ok: true, proof };
}
