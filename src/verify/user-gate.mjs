// The user-only gate for verify decisions that trust a repo's commands or loosen enforcement, on top of the
// shared gate (security/user-only.mjs: not the agent's shell, a real terminal, no agent process above this one,
// a chain that can't be read refuses) and the typed confirmation code `protect off` asks for.
//
//   userOnlyGate({ env, isTTY, ancestry }) -> { ok: true } | { ok: false, text }
//   confirmUser({ what, ... })              the gate, then a typed code
//
// Seams (isTTY, ancestry, tty, code) are for tests; the shared gate counts isTTY and ancestry only under armed
// test seams (memory/gate-env.mjs).

import { confirmTypedCode } from "../memory/typed-code.mjs";
import { userOnlyRefusal } from "../security/user-only.mjs";

export function userOnlyGate({ env = process.env, isTTY, ancestry } = {}) {
  const text = userOnlyRefusal({ env, isTTY, ancestry });
  return text ? { ok: false, text } : { ok: true };
}

/**
 * The gate, then the typed code. `what`: the change in the user's words.
 * @returns {Promise<{ ok: true } | { ok: false, text: string }>}
 */
export async function confirmUser({ what, env = process.env, isTTY, ancestry, tty, code } = {}) {
  const g = userOnlyGate({ env, isTTY, ancestry });
  if (!g.ok) return { ok: false, text: `${g.text} Nothing changed.` };
  return confirmTypedCode({ what, tty, code, isTTY: isTTY ?? (() => Boolean(process.stdin.isTTY && process.stdout.isTTY)) });
}
