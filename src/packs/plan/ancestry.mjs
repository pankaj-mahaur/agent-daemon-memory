// Is another agent running above this one? A WARNING for the user, never a refusal (plan 5.1, review of PL1). `env -u AD_TOOL_SHELL tmux ... claude`
// started by an agent gives an inner session whose terminal is a pty the agent types into; the prompt hook cannot tell that typing from a person's,
// but the process chain may: the host the hook belongs to is one agent, and a second run of agent processes above it hints that another drives it.
// It is only a hint: `setsid -f tmux new -d claude` drops the outer agent from the chain, and a user whose multiplexer server was first started
// inside an agent session has one in the chain. So the approve handler only appends a line to its reply for the user. The product's stated limit
// stays the one of security/agent-shell.mjs: an agent that drives a real interactive terminal can type like the user.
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
export function agentAbove({ chain, timeoutMs = 3000 } = {}) {
  try {
    return agentRuns(chain ?? processChain({ timeoutMs })) >= 2;
  } catch {
    return false;
  }
}
