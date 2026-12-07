// Public API: start the MCP memory server as a child process (JSON-RPC over stdio).

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { childEnv } from "./env.mjs";

export const SERVER_PATH = fileURLToPath(new URL("../mcp/memory-server.mjs", import.meta.url));

/**
 * @param {{root?: string, home?: string, env?: Record<string,string|undefined>, cwd?: string, project?: string, host?: string, args?: string[]}} [opts]
 * @returns {{pid: number|undefined, request: (method: string, params?: object) => Promise<object>, notify: (method: string, params?: object) => void, stop: () => Promise<number|null>}}
 */
export function startServer(opts = {}) {
  const args = [SERVER_PATH, ...(opts.project ? ["--project", opts.project] : []), ...(opts.host ? ["--host", opts.host] : []), ...(opts.args ?? [])];
  const child = spawn(process.execPath, args, { cwd: opts.cwd, env: childEnv(opts), stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  const waiting = new Map();
  let nextId = 1;
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      const w = waiting.get(msg.id);
      if (w) {
        waiting.delete(msg.id);
        w(msg);
      }
    }
  });
  const exited = new Promise((resolve) => child.on("close", (code) => {
    for (const w of waiting.values()) w({ error: { message: "server exited" } });
    waiting.clear();
    resolve(code);
  }));
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  return {
    pid: child.pid,
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        send({ id, method, params });
      });
    },
    notify(method, params = {}) {
      send({ method, params });
    },
    /** End stdin (the server answers what is in flight, then exits); killed after 5 s. */
    stop() {
      child.stdin.end();
      const t = setTimeout(() => child.kill(), 5000);
      return exited.finally(() => clearTimeout(t));
    },
  };
}
