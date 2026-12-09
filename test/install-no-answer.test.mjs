// An install whose input ends before the "Continue?" answer (a pipe, </dev/null, a CI step)
// stops cleanly: it says so, writes nothing, and exits 1 instead of dying on an unsettled await.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { build } = await import("../scripts/build-memory-package.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = (p) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
  made.push(d);
  return d;
};

function run(args, { env, cwd }) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env, cwd, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => resolve({ code, out }));
    c.stdin.end();
  });
}

test("install with no answer on stdin says so and changes nothing", { timeout: 120_000 }, async () => {
  const built = tmp("eof-build-");
  build({ out: built });
  const nm = path.join(tmp("eof-npx-"), "node_modules");
  const pkg = path.join(nm, "agent-daemon-memory");
  fs.cpSync(built, pkg, { recursive: true });
  for (const dep of ["jsonc-parser", "smol-toml"]) fs.cpSync(path.join(RUNTIME, "node_modules", dep), path.join(nm, dep), { recursive: true });
  const home = tmp("eof-home-");
  fs.mkdirSync(path.join(home, ".cursor"), { recursive: true });
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };

  const r = await run([path.join(pkg, "dist", "cli.mjs"), "install", "--host", "cursor"], { env, cwd: tmp("eof-cwd-") });
  assert.match(r.out, /Continue\? \[Y\/n\]/, r.out);
  assert.match(r.out, /No answer \(the input ended\): nothing changed/, r.out);
  assert.doesNotMatch(r.out, /unsettled top-level await/, r.out);
  assert.equal(r.code, 1, r.out);
  assert.ok(!fs.existsSync(path.join(home, ".cursor", "mcp.json")), "no Cursor config written");
  assert.ok(!fs.existsSync(path.join(env.AD_ROOT, "memory", "launch")), "no launcher written");
});
