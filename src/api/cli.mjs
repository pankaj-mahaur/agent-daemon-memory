// Public API: run one CLI command in this process (the agent-daemon-memory bin's main).

import { main } from "../memory-install/cli.mjs";
import { withWorkDir } from "../env/workdir.mjs";

/**
 * @param {string[]} argv  e.g. ["doctor"] or ["held", "--json"]
 * @param {{root?: string, home?: string, env?: Record<string,string|undefined>,
 *          log?: (line: string) => void, commandName?: string, appId?: "standalone"|"ad", cwd?: string,
 *          memory?: {context: {appId: string, root: string}},
 *          out?: ((line: string) => void) | {write: (chunk: string) => unknown} | null}} [ctx]
 *   commandName: how help, usage and notices name the commands (e.g. "ad memory"); default the
 *   package's pinned npx command. out: where each line streams as it is printed (a function gets
 *   the line, a writable gets the line and a newline); default process.stdout, or none when
 *   ctx.log is given (the caller has the lines already; an MCP server's stdout is its protocol), null for none.
 *   appId "ad" (or memory, a createMemory() instance of appId "ad"): notices name ad's commands
 *   ("ad rules …", "ad safety …", "ad memory held …"); a label for text only, it unlocks nothing.
 *   memory also supplies root when they are not given. cwd: the project folder the
 *   command runs for (default process.cwd()); the process's own cwd is never changed.
 *   The gates read the real terminal and the real process.env's agent-shell marker; env steers paths only.
 * @returns {Promise<{code: number|null, lines: string[]}>}
 */
export async function runCli(argv, ctx = {}) {
  const lines = [];
  const sink = ctx.out === undefined ? (typeof ctx.log === "function" ? null : process.stdout) : ctx.out;
  const stream = typeof sink === "function" ? sink : sink && typeof sink.write === "function" ? (l) => sink.write(`${l}\n`) : () => {};
  const log = (l) => {
    const line = String(l);
    lines.push(line);
    stream(line);
    ctx.log?.(l);
  };
  const mem = ctx.memory?.context ?? null;
  const root = ctx.root ?? mem?.root;
  const home = ctx.home;
  const appId = ctx.appId ?? mem?.appId;
  const env = { ...(ctx.env ?? process.env), ...(root ? { AD_ROOT: root } : {}) };
  const ctxOpts = { ...(root ? { root } : {}), ...(home ? { home } : {}) };
  const opts = { log, env, ctx: ctxOpts, ...(ctx.commandName ? { commandName: ctx.commandName } : {}), ...(appId === "ad" ? { appId: "ad" } : {}) };
  const code = await withWorkDir(ctx.cwd, () => main([...argv], opts));
  return { code, lines };
}
