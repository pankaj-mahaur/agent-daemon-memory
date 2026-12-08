// Public API: run one hook event the way a host runs it (bin/hook.mjs, exec form, no shell),
// or in process (dispatchHook, API v2: the same dispatcher body, no child process).

import { spawn } from "node:child_process";
import { HOOK_PATH, launcherServes } from "../hooks/routes.mjs";
import { childEnv } from "./env.mjs";

export { HOOK_PATH, launcherServes };
import { dispatchesSettled } from "../hooks/dispatch.mjs";
export { dispatchHook } from "../hooks/dispatch.mjs";

/**
 * Close the store in-process dispatchHook calls opened (the process-wide handle hooks share),
 * so its file can be deleted (Windows keeps an open file busy). It waits for every call made
 * before it and for an open in progress, then closes; the next dispatchHook opens it again.
 * Call it after your last dispatchHook, not from inside a hook. Loads only the store module.
 */
export async function closeHooks() {
  await dispatchesSettled();
  const { closeDbSettled } = await import("../memory/episodic.mjs");
  await closeDbSettled();
}

/**
 * @param {string} event  tool.before, tool.after, prompt.submit, session.start, session.end, stop, subagent.stop
 * @param {object} [input]  The host's hook payload (JSON).
 * @param {{root?: string, home?: string, env?: Record<string,string|undefined>, host?: string, plugin?: boolean, timeoutMs?: number}} [ctx]
 * @returns {Promise<{code: number|null, output: object|null, raw: string}>}
 */
export function runHook(event, input = {}, ctx = {}) {
  const args = [HOOK_PATH, String(event), ...(ctx.host ? ["--host", ctx.host] : []), ...(ctx.plugin ? ["--plugin"] : [])];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env: childEnv(ctx), stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let raw = "";
    const timer = setTimeout(() => child.kill(), ctx.timeoutMs ?? 30_000);
    child.stdout.on("data", (d) => (raw += d));
    child.on("error", (err) => (clearTimeout(timer), reject(err)));
    child.on("close", (code) => {
      clearTimeout(timer);
      let output = null;
      try {
        output = raw ? JSON.parse(raw) : null;
      } catch {
        output = null;
      }
      resolve({ code, output, raw });
    });
    child.stdin.end(JSON.stringify(input ?? {}));
  });
}
