// Is another agent running above this one? (plan 5.1, review of PL1.) `env -u AD_TOOL_SHELL tmux ... claude` started by an agent gives an inner
// session whose shell carries no agent marker and whose terminal is a pty the agent types into. The prompt hook cannot tell that typing from a
// person's, but the process chain can: the host the hook belongs to is one agent, and an agent ABOVE it (a second run of agent processes in the
// chain) means this session is being driven by another. The approve handler refuses then.
// Linux and macOS read the chain from /proc or ps, Windows from one PowerShell call (memory/ancestry.mjs, the walk `review` uses); it runs only
// for a typed approve line. A walk that fails or finds no agent says "none above": this is a second layer beside the typed-prompt and
// agent-shell checks, not a proof (an agent that is not in the list, or that drives a real terminal's own input, is the documented limit).

import { AGENTS, processChain } from "../../memory/ancestry.mjs";

/** How many separate runs of agent processes sit above chain[0] (adjacent ones, e.g. a launcher and its node child, are one run). */
export function agentRuns(chain) {
  let runs = 0;
  let prev = false;
  for (let i = 1; i < (chain?.length ?? 0); i++) {
    const hit = AGENTS.some(([, test]) => test(chain[i]));
    if (hit && !prev) runs++;
    prev = hit;
  }
  return runs;
}

/** True when a second agent runs above this one. `chain` is for tests; the default walks this process's own chain. */
export function agentAbove({ chain } = {}) {
  try {
    return agentRuns(chain ?? processChain()) >= 2;
  } catch {
    return false;
  }
}
