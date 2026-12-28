// V4 (memory split): held, assign and consolidate as this package's CLI verbs, through
// runCli, with ctx.commandName (how help and notices name the commands) and ctx.out
// (where the lines stream).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import "./arm-seams.mjs";

const ROOT = mkdtempSync(path.join(tmpdir(), "ad-v4-verbs-"));
process.env.HOME = ROOT;
process.env.USERPROFILE = ROOT;
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "AD_HOME"]) delete process.env[k];

const { runCli } = await import("../src/api/cli.mjs");
const { parseVerbArgs } = await import("../src/memory/memory-verbs-cli.mjs");
const { defaultCommandName } = await import("../src/memory/command-name.mjs");
const ep = await import("../src/memory/episodic.mjs");

const PROJECT = path.join(ROOT, "work", "app");
mkdirSync(path.join(PROJECT, ".git"), { recursive: true });
const NO_TTY = () => false;
const quiet = { out: null, isTTY: NO_TTY };

after(async () => {
  try {
    (await ep.db())?.close?.();
  } catch {
    // closed already
  }
  rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test("help names the commands as the caller types them: ad memory, or the pinned npx command", async () => {
  const ad = await runCli(["--help"], { ...quiet, commandName: "ad memory" });
  assert.equal(ad.code, 0);
  const text = ad.lines.join("\n");
  assert.match(text, /^Usage: ad memory <command>$/m);
  for (const v of ["held", "assign", "consolidate"]) assert.match(text, new RegExp(`^  ${v} `, "m"));
  const own = await runCli(["--help"], quiet);
  assert.match(own.lines.join("\n"), /^Usage: npx -y agent-daemon-memory@\d+\.\d+\.\d+\S* <command>$/m);
  assert.ok(own.lines[0].includes(`\nUsage: ${defaultCommandName()} <command>\n`));

  for (const v of ["held", "assign", "consolidate"]) {
    const r = await runCli([v, "--help"], { ...quiet, commandName: "ad memory" });
    assert.equal(r.code, 0);
    assert.match(r.lines.join("\n"), new RegExp(`^Usage: ad memory ${v}\\b`));
  }
  const bad = await runCli(["consolidate", "--nope"], { ...quiet, commandName: "ad memory" });
  assert.equal(bad.code, 1);
  assert.match(bad.lines.join("\n"), /unknown option --nope\nUsage: ad memory consolidate/);
});

test("ctx.out streams each line to a function or a writable; null keeps them in lines only", async () => {
  const seen = [];
  const r = await runCli(["held", "--help"], { out: (l) => seen.push(l), commandName: "ad memory" });
  assert.deepEqual(seen, r.lines);
  let written = "";
  const w = await runCli(["held", "--help"], { out: { write: (s) => (written += s) }, commandName: "ad memory" });
  assert.equal(written, w.lines.map((l) => `${l}\n`).join(""));
  const none = await runCli(["held", "--help"], { out: null });
  assert.ok(none.lines.length > 0);
});

test("ctx.log given and no ctx.out: nothing goes to process.stdout (an MCP server's stdout is its protocol)", async () => {
  const seen = [];
  const write = process.stdout.write;
  let leaked = "";
  process.stdout.write = (s, ...rest) => { leaked += String(s); return true; };
  try {
    await runCli(["held", "--help"], { log: (l) => seen.push(l), commandName: "ad memory" });
  } finally {
    process.stdout.write = write;
  }
  assert.ok(seen.length > 0);
  assert.ok(!leaked.includes("Usage: ad memory held"), leaked);
});

test("held lists what memory keeps back; accept refuses from the agent's shell", async () => {
  const cwd = process.cwd();
  process.chdir(PROJECT);
  try {
    const list = await runCli(["held", "--json"], quiet);
    assert.equal(list.code, 0, list.lines.join("\n"));
    assert.ok(Array.isArray(JSON.parse(list.lines[0])));
    const r = await runCli(["held", "accept", "L1"], { ...quiet, env: { ...process.env, AD_TOOL_SHELL: "1" }, commandName: "ad memory" });
    assert.equal(r.code, 2);
    assert.match(r.lines.join("\n"), /ad memory held accept is the user's command.*Nothing changed; carry on without it/);
  } finally {
    process.chdir(cwd);
  }
});

test("assign --list answers; assign itself needs your own terminal", async () => {
  const list = await runCli(["assign", "--list"], quiet);
  assert.equal(list.code, 0, list.lines.join("\n"));
  const r = await runCli(["assign", "learnings:1", "--project", PROJECT], { ...quiet, commandName: "ad memory" });
  assert.equal(r.code, 2, r.lines.join("\n"));
  assert.match(r.lines.join("\n"), /ad memory assign is the user's command.*Nothing changed; carry on without it/);
  assert.deepEqual(parseVerbArgs("assign", ["learnings:1", "--project", "/x"]), { flags: { project: "/x" }, positionals: ["learnings:1"] });
  assert.ok(parseVerbArgs("assign", ["--project"]).error);
});

test("assign takes the review token like held: an agent's ancestry is refused even with a TTY", async () => {
  const { memoryAssign } = await import("../src/memory/assign.mjs");
  const lines = [];
  const code = await memoryAssign({ ref: "learnings:1", project: PROJECT, handle: await ep.db(), io: { ask: async () => "y" }, out: (l) => lines.push(l), env: {}, isTTY: () => true, ancestry: () => ({ verdict: "agent", agent: "some-agent" }), command: "ad memory" });
  assert.equal(code, 2, lines.join("\n"));
});

test("consolidate scans; applying needs the review token", async () => {
  const cwd = process.cwd();
  process.chdir(PROJECT);
  try {
    const scan = await runCli(["consolidate", "--dry-run"], quiet);
    assert.equal(scan.code, 0, scan.lines.join("\n"));
    assert.match(scan.lines[0], /^Scanned \d+ active learning/);
    // No reviewed proposal: nothing is applied, before any token is asked for.
    const apply = await runCli(["consolidate", "--apply-merges"], { ...quiet, commandName: "ad memory" });
    assert.equal(apply.code, 1, apply.lines.join("\n"));
    assert.match(apply.lines.join("\n"), /^ad memory consolidate: no reviewed merge proposal to apply/m);
  } finally {
    process.chdir(cwd);
  }
});
