// Public API: run one CLI command in this process (the agent-daemon-memory bin's main).

import { main } from "../memory-install/cli.mjs";

/**
 * @param {string[]} argv  e.g. ["doctor"] or ["doctor", "--json"]
 * @param {{root?: string, home?: string, env?: Record<string,string|undefined>, log?: (line: string) => void}
 *   The gates read the real terminal and the real process.env's agent-shell marker; env steers paths only.} [ctx]
 * @returns {Promise<{code: number|null, lines: string[]}>}
 */
export async function runCli(argv, ctx = {}) {
  const lines = [];
  const log = (l) => {
    lines.push(String(l));
    ctx.log?.(l);
  };
  const env = { ...(ctx.env ?? process.env), ...(ctx.root ? { AD_ROOT: ctx.root } : {}) };
  const ctxOpts = { ...(ctx.root ? { root: ctx.root } : {}), ...(ctx.home ? { home: ctx.home } : {}) };
  const code = await main([...argv], { log, env, ctx: ctxOpts });
  return { code, lines };
}
