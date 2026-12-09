// The user-only gate for verify decisions that loosen enforcement or trust a repo's commands.
//
// TODO(fix/security-self-protect): this is a LOCAL INTERFACE. The self-protect lane adds a shared
// user-only gate (with its agent-ancestor check) and a shared signing helper for the user-only
// switch files (verify/settings.json and the repo-trust file below). After it lands, `userOnlyGate`
// below delegates to the shared gate and `signedRead` / `signedWrite` sign and verify those files;
// nothing else in src/verify changes.
//
//   userOnlyGate({ env, isTTY, ancestry }) -> { ok: true } | { ok: false, text }
//   confirmUser({ what, ... })               the gate, then a typed code (like `protect off`)
//
// The gate refuses when: the shell is the agent's (AD_TOOL_SHELL=1), there is no terminal, or an
// ancestor process of this one is an agent host. A PTY wrapper plus `env -i` defeats the first two;
// the ancestor walk does not care about the environment.

import { confirmTypedCode } from "../memory/typed-code.mjs";
import { probeAncestry } from "../memory/ancestry.mjs";

const realTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
// Why the chain can't vouch for the terminal: no verdict at all, as opposed to "an agent is above".
const UNDETERMINED = new Set(["probe-failed", "no-host"]);

/**
 * The shared gate's stand-in. `ancestry`: a function returning the parent-chain verdict ({ verdict: "agent", agent }
 * | { verdict: "unknown", why } | ...); tests pass one, the real call walks the process chain (memory/ancestry.mjs:
 * /proc on Linux, ps on macOS, PowerShell on Windows). A chain that can't be read refuses too (fail closed).
 */
export function userOnlyGate({ env = process.env, isTTY = realTTY, ancestry = probeAncestry } = {}) {
  if (env.AD_TOOL_SHELL === "1") return { ok: false, text: "this runs in the agent's shell" };
  if (!isTTY()) return { ok: false, text: "this needs your own terminal" };
  let found;
  try {
    found = ancestry() ?? { verdict: "unknown", why: "probe-failed" };
  } catch {
    found = { verdict: "unknown", why: "probe-failed" };
  }
  if (found.verdict === "agent") return { ok: false, text: `this terminal was started by an agent (${String(found.agent ?? "agent").slice(0, 40)})` };
  if (found.verdict === "unknown" && UNDETERMINED.has(found.why)) return { ok: false, text: "this needs your own terminal, and the process chain above this one couldn't be read to confirm it is" };
  return { ok: true };
}

/**
 * The gate, then the typed code. `what`: the change in the user's words. Seams for tests: isTTY,
 * ancestry, tty ({ ask }), code.
 * @returns {Promise<{ ok: true } | { ok: false, text: string }>}
 */
export async function confirmUser({ what, env = process.env, isTTY = realTTY, ancestry, tty, code } = {}) {
  const g = userOnlyGate({ env, isTTY, ...(ancestry !== undefined ? { ancestry } : {}) });
  if (!g.ok) return { ok: false, text: `${g.text}; nothing changed` };
  return confirmTypedCode({ what, tty, code, isTTY });
}
