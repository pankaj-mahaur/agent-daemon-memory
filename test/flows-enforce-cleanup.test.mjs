// `flows enforce` is gone (28 Dec 2026). A matcher an older version widened is put back exactly, by the flows ledger's
// record, on install, repair, setup and `flows uninstall`; the verb is unknown; old config and guards.json entries are ignored.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-flows-enforce-"));
process.env.HOME = ROOT;
process.env.USERPROFILE = ROOT;
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "CLAUDE_CONFIG_DIR"]) delete process.env[k];
after(() => fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const { cleanEnforce } = await import("../src/flows/enforce-cleanup.mjs");
const { cleanEnforceStep } = await import("../src/memory-install/install.mjs");
const { uninstallClaudeSide } = await import("../src/flows/codex-host.mjs");
const { flowsMain } = await import("../src/flows/cli.mjs");
const { routesFor } = await import("../src/hooks/routes.mjs");
const { planClaudeSetup, applyOps, MEMORY_STEPS } = await import("../src/memory-install/setup.mjs");
const { openLedger2ForWrite, upsertItem, writeLedger2 } = await import("../src/memory-install/ledger2.mjs");
const { launcherFile } = await import("../src/memory/launch/dists.mjs");
const { toolBefore } = await import("../src/hooks/tool-before.mjs");

const BASE = "Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit";
const WIDE = `${BASE}|Workflow|Agent`;
let n = 0;
/** A home as an older version left it with `flows enforce on`: the widened matcher, its ledger item, the config. */
async function home() {
  const h = path.join(ROOT, `h${++n}`);
  const root = path.join(h, ".agent-daemon");
  fs.mkdirSync(path.join(root, "flows"), { recursive: true });
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  const file = path.join(h, ".claude", "settings.json");
  const routes = routesFor(MEMORY_STEPS, "claude").filter((r) => r.event === "tool.before");
  const plan = planClaudeSetup('{\n  "model": "opus", // mine\n  "hooks": {}\n}\n', { launcher: launcherFile(root), routes, marker: true, file });
  const text = applyOps(plan.body, plan.ops).text;
  assert.ok(text.includes(`"${BASE}"`), "a default install's matcher");
  fs.writeFileSync(file, text.replace(`"${BASE}"`, `"${WIDE}"`));
  const ledgerFile = path.join(root, "flows", "ledger.json");
  const { ledger } = openLedger2ForWrite(root, { file: ledgerFile });
  upsertItem(ledger, { host: "claude-code", kind: "hook-matcher", file, locator: { hostEvent: "PreToolUse", event: "tool.before", script: launcherFile(root) }, value: { from: BASE, to: WIDE } });
  await writeLedger2(root, ledger, { file: ledgerFile });
  fs.writeFileSync(path.join(root, "flows", "config.json"), JSON.stringify({ enforce: { value: "on", compiled: { enforce: true } } }));
  return { h, root, file, text, ledgerFile, read: () => fs.readFileSync(file, "utf8") };
}

test("the widened matcher goes back byte for byte, once, and the ledger item goes", async () => {
  const H = await home();
  const r = await cleanEnforce({ home: H.h, env: {}, root: H.root });
  assert.equal(r.code, 0);
  assert.match(r.lines.join(" "), /flows enforce.*is gone/);
  assert.equal(H.read(), H.text);
  assert.equal(fs.existsSync(H.ledgerFile), false);
  assert.deepEqual(await cleanEnforce({ home: H.h, env: {}, root: H.root }), { code: 0, lines: [] });
});

test("install, repair and setup run it; flows uninstall too", async () => {
  const a = await home();
  const said = [];
  await cleanEnforceStep({ home: a.h, env: {}, root: a.root, out: (l) => said.push(l) });
  assert.equal(a.read(), a.text);
  assert.equal(said.length, 1);
  const b = await home();
  assert.equal((await uninstallClaudeSide({ root: b.root, home: b.h, env: {} })).code, 0);
  assert.equal(b.read(), b.text);
  const src = (f) => fs.readFileSync(new URL(`../src/memory-install/${f}`, import.meta.url), "utf8");
  for (const f of ["install.mjs", "setup.mjs"]) assert.match(src(f), /if \(!opts\.dryRun\) await .*cleanEnforceStep/, f);
});

test("a matcher the user changed since is left as it is; no settings file is made", async () => {
  const H = await home();
  const mine = H.read().replace(WIDE, `${WIDE}|Read`);
  fs.writeFileSync(H.file, mine);
  assert.match((await cleanEnforce({ home: H.h, env: {}, root: H.root })).lines.join(" "), /left as it is/);
  assert.equal(H.read(), mine);
  const G = await home();
  fs.rmSync(G.file);
  assert.equal((await cleanEnforce({ home: G.h, env: {}, root: G.root })).code, 0);
  assert.equal(fs.existsSync(G.file), false);
});

test("nothing recorded: nothing is read or written", async () => {
  const h = path.join(ROOT, "empty");
  assert.deepEqual(await cleanEnforce({ home: h, env: {}, root: path.join(h, ".agent-daemon") }), { code: 0, lines: [] });
  assert.equal(fs.existsSync(h), false);
});

test("the verb is gone, and an old compiled entry in guards.json decides nothing", async () => {
  const H = await home();
  const lines = [];
  assert.equal(await flowsMain(["enforce", "on"], { out: (l) => lines.push(l), env: {}, home: H.h, root: H.root, isTTY: () => true, cwd: H.h }), 1);
  assert.doesNotMatch(lines.join("\n"), /flows enforce/);
  fs.writeFileSync(path.join(H.root, "guards.json"), JSON.stringify({ version: 1, generation: 1, projects: {}, global: { rules: [] }, ruleCount: 0, flows: { enforce: true, profile: "budget", wave: 1, roles: {} } }));
  for (const tool_name of ["Workflow", "Agent"]) assert.equal(toolBefore({ tool_name, tool_input: { name: "flow:build-run", subagent_type: "flow:scout", args: { profile: "quality" } }, cwd: H.h }, { root: H.root }), null);
});
