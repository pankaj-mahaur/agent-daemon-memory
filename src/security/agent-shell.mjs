// The agent-shell guard (D49). Commands that accept, release or promote
// memory, and later account and import approvals, must be typed by the user,
// not run by an agent on their behalf.
//
// Two signals:
//   - AD_TOOL_SHELL=1, which harness setup puts into every tool shell of ad's
//     own engine (shell_environment_policy.set). No override.
//   - a TTY on stdin and stdout. Other hosts' tool shells have none. Tests
//     inject isTTY; there is deliberately no environment variable that skips
//     it, since an agent could set that too. An agent with a PTY-backed shell
//     in another host is outside this gate (SECURITY.md says so).

const realTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

/**
 * @param {{cmd: string}} opts  cmd: the whole command as the user types it, e.g. "ad memory held accept"
 * @returns {string|null} the refusal text, or null when the command may run
 */
export function refuseInAgentShell({ cmd, env = process.env, isTTY = realTTY, needTty = true }) {
  const text = `${cmd} is the user's command, for their own terminal. Nothing changed; carry on without it.`;
  if (env.AD_TOOL_SHELL === "1") return text;
  if (needTty && !isTTY()) return text;
  return null;
}
