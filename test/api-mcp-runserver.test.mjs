// V7: ad's MCP shim serves in-process (runServer) or runs SERVER_PATH with --app ad; either
// way the record tools' replies name ad's commands. appId is a label only.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), "ad-v7-mcp-"));
after(() => fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const { startServer } = await import("../src/api/mcp.mjs");
const MCP = pathToFileURL(path.resolve("src/api/mcp.mjs")).href;

function where(name) {
  const home = path.join(BASE, name);
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  for (const k of ["AD_MEMORY_DB", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR", "AD_HOOK_NO_MIGRATE"]) delete env[k];
  return { home, project, root: env.AD_ROOT, env };
}

const INIT = { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "1" } };
const RECORD = { name: "memory_record_learning", arguments: { text: "deploys wait for the staging check", kind: "decision" } };

// A tiny stdio client for a child that serves MCP.
function client(child) {
  let buf = "";
  const waiting = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      try {
        const m = JSON.parse(line);
        waiting.get(m.id)?.(m);
      } catch {
        // not a protocol line
      }
    }
  });
  let id = 0;
  return (method, params) => new Promise((resolve) => {
    waiting.set(++id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

test("SERVER_PATH, with --app ad and without: a record is in use at once and nothing is asked", async () => {
  for (const [args, want] of [[["--app", "ad"], /in use in this project now, marked unreviewed/], [[], /in use in this project now, marked unreviewed/]]) {
    const w = where(`path-${args.length}`);
    const s = startServer({ root: w.root, home: w.home, env: w.env, project: w.project, args });
    await s.request("initialize", INIT);
    const r = await s.request("tools/call", RECORD);
    await s.stop();
    assert.match(r.result.content[0].text, want);
  }
});

test("runServer({ appId: \"ad\" }) serves stdio in the calling process", async () => {
  const w = where("inproc");
  // An --app already in argv (both forms) never wins over runServer's appId.
  const script = `process.argv.push("--app", "standalone", "--app=standalone");
    const { runServer } = await import(${JSON.stringify(MCP)});
    await runServer(${JSON.stringify({ appId: "ad", root: w.root, home: w.home, project: w.project })});`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], { env: w.env, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  const call = client(child);
  await call("initialize", INIT);
  const r = await call("tools/call", RECORD);
  child.stdin.end();
  await new Promise((res) => child.on("close", res));
  assert.match(r.result.content[0].text, /in use in this project now, marked unreviewed/);
});

test("runServer: an unknown appId is refused before anything is served", async () => {
  const { runServer } = await import("../src/api/mcp.mjs");
  await assert.rejects(runServer({ appId: "evil" }), /unknown appId/);
});
