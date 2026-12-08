// API v2 (V8): the last verbs ad needs so it carries no memory code of its own:
// install.adoptLauncher / restoreFailOpen, rules.switch, review.interactive's
// offerSafety / afterRules, learnings.forget, ingest.run's logReason, portability's to/from
// forms and review.terminalProof. Temp homes and roots only.

import "./arm-seams.mjs";
import { test, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMemory } from "../src/api/index.mjs";
import { testSeams } from "../src/memory/gate-env.mjs";
import { openLedger2ForWrite, writeLedger2, upsertItem, readLedger2 } from "../src/memory-install/ledger2.mjs";
import { makeContext } from "../src/memory-install/install.mjs";
import * as S from "../src/memory-install/setup.mjs";
import { writeGuards } from "../src/hooks/guards.mjs";
import { PRODUCT } from "../src/product.mjs";

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad api v8 ")));
const mems = [];
after(() => {
  for (const m of mems) m.store.close();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
function memory(name, appId = "ad") {
  const home = path.join(base, name);
  const root = path.join(home, ".agent-daemon");
  const project = path.join(home, "work", "app");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
  for (const k of ["AD_MEMORY_DB", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete env[k];
  const mem = createMemory({ appId, root, home, env });
  mems.push(mem);
  return { mem, root, home, project };
}
const clearSeams = () => { for (const k of Object.keys(testSeams)) delete testSeams[k]; };
beforeEach(() => { clearSeams(); Object.assign(testSeams, { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }) }); });
afterEach(clearSeams);

test("review.terminalProof: read-only own-terminal check", () => {
  const { mem } = memory("proof");
  assert.deepEqual(mem.review.terminalProof(), { ok: true, verdict: "terminal" });
  testSeams.ancestry = () => ({ verdict: "agent", agent: "claude" });
  assert.deepEqual(mem.review.terminalProof(), { ok: false, why: "claude runs it" });
  testSeams.isTTY = () => false;
  assert.deepEqual(mem.review.terminalProof(), { ok: false, why: "no terminal" });
});

test("install.adoptLauncher drops the launcher's ledger items ad init replaced; gated and validated", async () => {
  const { mem, root, home } = memory("adopt");
  const file = path.join(home, ".claude", "settings.json");
  const script = path.join(root, "launch", "run.mjs");
  const opened = openLedger2ForWrite(root);
  upsertItem(opened.ledger, { host: "claude-code", kind: "hook", file, locator: { hostEvent: "PreToolUse", event: "tool.before", script }, value: {} });
  upsertItem(opened.ledger, { host: "claude-code", kind: "hook", file, locator: { hostEvent: "Stop", event: "stop", script }, value: {} });
  await writeLedger2(root, opened.ledger);
  await assert.rejects(mem.install.adoptLauncher([{ hostEvent: "PreToolUse", event: "tool.before", script: "rel.mjs" }]), /absolute script/);
  assert.equal(await mem.install.adoptLauncher([{ hostEvent: "PreToolUse", event: "tool.before", script }]), 1);
  assert.deepEqual(readLedger2(root).items.map((i) => i.locator.event), ["stop"]);
  await assert.rejects(mem.install.adoptLauncher([{ hostEvent: "Stop", event: "stop", script }], { file: path.join(home, "elsewhere.json") }), /file must be/);
  // The launcher entry is still in the file and no dispatcher serves the event: its item stays.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "node", args: [script, "stop"] }] }] } }));
  assert.equal(await mem.install.adoptLauncher([{ hostEvent: "Stop", event: "stop", script }]), 0);
  assert.deepEqual(readLedger2(root).items.map((i) => i.locator.event), ["stop"]);
  testSeams.isTTY = () => false;
  await assert.rejects(mem.install.adoptLauncher([{ hostEvent: "Stop", event: "stop", script }]), { code: "REVIEW_REFUSED" });
});

test("install.restoreFailOpen: nothing raised, nothing written; refused without a terminal", async () => {
  const { mem } = memory("failopen");
  assert.deepEqual(await mem.install.restoreFailOpen(), { restored: false, changed: false });
  testSeams.isTTY = () => false;
  await assert.rejects(mem.install.restoreFailOpen(), { code: "REVIEW_REFUSED" });
});

test("rules.switch: a non-token is refused, no token raises only, a token runs the switch", async () => {
  const { mem } = memory("switch");
  await assert.rejects(mem.rules.switch({ fake: true }), { code: "REVIEW_REFUSED" });
  const r = await mem.rules.switch();
  assert.equal(r.changed, false);
  const { token } = await mem.review.token();
  assert.equal((await mem.rules.switch(token)).changed, false);
  testSeams.isTTY = () => false;
  await assert.rejects(mem.rules.switch(), { code: "REVIEW_REFUSED" });
});

test("learnings.forget archives an accepted note; token-gated", async () => {
  const { mem, project } = memory("forget");
  const id = await mem.record({ text: "use pnpm in this repo", cwd: project });
  const { token } = await mem.review.token();
  await mem.review.accept(token, id);
  await assert.rejects(mem.learnings.forget(null, id, { cwd: project }), { code: "REVIEW_REFUSED" });
  const r = await mem.learnings.forget(token, id, { cwd: project });
  assert.equal(r.archived, true);
  assert.deepEqual(r.rulesRemoved, []);
  assert.ok(!(await mem.recall({ cwd: project })).rows.some((x) => x.id === id));
  await assert.rejects(mem.learnings.forget(token, id, { cwd: project, memoryFile: path.join(project, "notes.md") }), /memoryFile may name only/);
  assert.equal((await mem.learnings.forget(token, id, { cwd: project })).archived, false);
});

test("review.interactive: afterRuleStep is never passed through; afterRules gets no token", async () => {
  const { mem, project } = memory("interactive");
  const code = await mem.review.interactive({ cwd: project, input: async () => "q", out: () => {}, afterRuleStep: () => { throw new Error("leaked"); }, afterRules: (s) => assert.deepEqual(Object.keys(s).sort(), ["ask", "out"]) });
  assert.equal(typeof code, "number");
});

test("ingest.run keeps the host's triage reason in the session-log line", async () => {
  const { mem, project } = memory("ingest");
  const r = await mem.ingest.run({ learnings: [{ text: "prefer rg over grep here", type: "preference" }], sessionId: "s-v8", cwd: project, logReason: "long-\nsession\u0007" });
  assert.ok(r.sessionLog?.ok, JSON.stringify(r.sessionLog));
  const last = fs.readFileSync(r.sessionLog.path, "utf8").trim().split("\n").pop();
  assert.equal(JSON.parse(last).triage, "long- session");
});

test("portability: exportStore({ to }) and importStore(token, { from })", async () => {
  const a = memory("port-a");
  await a.mem.record({ text: "a note that travels", cwd: a.project });
  const to = path.join(a.home, "out", "copy.db");
  const ex = await a.mem.portability.exportStore({ to });
  assert.equal(ex.dest, to);
  const b = memory("port-b");
  const { token } = await b.mem.review.token();
  const dry = await b.mem.portability.importStore(token, { from: to, dryRun: true });
  assert.equal(dry.dryRun, true);
  await assert.rejects(b.mem.portability.importStore({ from: to }), { code: "REVIEW_REFUSED" });
});

test("rules.switch: with an .env rule in force and a valid token, Read stays in the rules check's matcher", async () => {
  const h = fs.mkdtempSync(path.join(base, "switch-read-"));
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  const file = path.join(h, ".claude", "settings.json");
  fs.writeFileSync(file, JSON.stringify({ enabledPlugins: { [`${PRODUCT.plugin}@${PRODUCT.marketplace}`]: true } }, null, 2) + "\n");
  const root = path.join(h, ".agent-daemon");
  const env = { HOME: h, USERPROFILE: h, CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: root, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const ctx = makeContext({ env, home: h, root, viaLauncher: false, resolve: () => null, out: (l) => lines.push(String(l)), isTTY: () => true, claudeVersion: async () => "2.1.319", lockWaitMs: 50 });
  assert.equal(await S.setup({ ctx, hosts: ["claude-code"] }), 0, lines.join("\n"));
  const ENV_READ = { id: 2, kind: "command", decision: "ask", reason: "starter safety policy", scope: "all", project: "policy", rule: { type: "policy", family: "env-read" } };
  writeGuards({ projects: {}, global: { rules: [ENV_READ] }, ruleCount: 1 }, { root });
  const mem = createMemory({ appId: "ad", root, home: h, env: { ...env } });
  mems.push(mem);
  const { token } = await mem.review.token();
  await mem.rules.switch(token);
  await mem.rules.switch(token);
  const group = (JSON.parse(fs.readFileSync(file, "utf8")).hooks?.PreToolUse ?? []).find((g) => (g.hooks ?? []).some((x) => x.args?.includes("tool.before")));
  assert.ok(group, "the rules check entry is there");
  assert.match(String(group.matcher ?? ""), /(^|\|)Read(\||$)/);
});
