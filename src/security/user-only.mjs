// The shared gate for the user's own switches that don't take the review token (`verify config
// guard=off|stopcheck=warn|off`). `protect off` takes the token and the typed code
// (memory/review-service.mjs); this gate is its lighter sibling: the same three signals.
//
//   1. the agent-shell marker (AD_TOOL_SHELL=1) is not set;
//   2. a real terminal is on stdin and stdout;
//   3. no agent process is above this one: the parent chain is walked (/proc on Linux, ps on
//      macOS, one PowerShell on Windows) and a known coding agent
//      process (memory/ancestry.mjs AGENTS), or a node host running one, anywhere above refuses. The marker is an
//      env var: `env -i` strips it, a pseudo-terminal supplies the terminal. The parent chain
//      is what neither can hide. A chain that can't be read refuses too (fail closed).
//
//   userOnlyRefusal({ env, isTTY, ancestry }) → null when the user's own terminal, else the refusal text
//   agentAncestor({ ancestry })               → { agent: label|null, determined: boolean }
//
// Test stand-ins (isTTY, ancestry) count only under node's test runner, as the review token's do.

import { agentShell, realTTY, seam } from "../memory/gate-env.mjs";
import { probeAncestry } from "../memory/ancestry.mjs";

/** Why the chain can't vouch for the terminal: not a verdict about an agent, but no verdict at all. */
const UNDETERMINED = new Set(["probe-failed", "no-host"]);

/** Which agent is above this process, and whether the chain could be read at all. */
export function agentAncestor({ ancestry } = {}) {
  const found = seam(ancestry, probeAncestry)() ?? { verdict: "unknown", why: "probe-failed" };
  if (found.verdict === "agent") return { agent: found.agent ?? "agent", determined: true };
  return { agent: null, determined: !(found.verdict === "unknown" && UNDETERMINED.has(found.why)) };
}

export const USER_ONLY_TEXTS = Object.freeze({
  toolShell: "this is the user's decision and can't run from the agent's own shell: run it yourself in a terminal.",
  noTty: "this needs an interactive terminal (your own, not a script or a pipe).",
  agent: (a) => `this is the user's decision: a ${a} process is above this one, so it isn't your own terminal.`,
  undetermined: "this needs your own terminal, and the process chain above this one couldn't be read to confirm it is.",
});

/** → null (the user's own terminal), or the refusal text. */
export function userOnlyRefusal({ env = process.env, isTTY, ancestry } = {}) {
  if (agentShell(env)) return USER_ONLY_TEXTS.toolShell;
  if (!seam(isTTY, realTTY)()) return USER_ONLY_TEXTS.noTty;
  const a = agentAncestor({ ancestry });
  if (a.agent) return USER_ONLY_TEXTS.agent(a.agent);
  if (!a.determined) return USER_ONLY_TEXTS.undetermined;
  return null;
}
