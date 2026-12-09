// `setup --allow-wrapup` (13 §5.2, O-5, opt-in): the two wrap-up tools in Claude Code's permissions.allow, so the
// automatic path doesn't ask once per session. One ledger item per rule; uninstall takes out exactly those, whatever the
// file's layout, and only names from the closed set. Also: Codex's typed command is the whole of its wrap-up (no Stop,
// SessionEnd or PreCompact hook is written there: the W0 results of 13 are no-go for them).
// Temp homes and roots only; no real host runs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { makeContext, uninstall } = await import("../src/memory-install/install.mjs");
const S = await import("../src/memory-install/setup.mjs");
const { readLedger2, upsertItem, writeLedger2, carriesIdentity } = await import("../src/memory-install/ledger2.mjs");
const { wrapupAllowRules, wrapupToolNames, isWrapupAllowRule } = await import("../src/memory-install/allow-rules.mjs");
const { codexSkillName, invocation } = await import("../src/memory-install/command-skills.mjs");
const R = await import("../src/hooks/routes.mjs");
const { PRODUCT } = await import("../src/product.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const PLUGIN_KEY = `${PRODUCT.plugin}@${PRODUCT.marketplace}`;
const PLUGIN_RULES = wrapupAllowRules({ plugin: true });
const PLAIN_RULES = wrapupAllowRules({ plugin: false });

function home(settings, { plugin = true } = {}) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-allow-home-"));
  made.push(h);
  fs.mkdirSync(path.join(h, ".claude"), { recursive: true });
  let s = settings;
  if (plugin && s && typeof s === "object") s = { ...s, enabledPlugins: { [PLUGIN_KEY]: true } };
  fs.writeFileSync(path.join(h, ".claude", "settings.json"), typeof s === "string" ? s : `${JSON.stringify(s, null, 2)}\n`);
  const env = { HOME: h, USERPROFILE: h, CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: path.join(h, ".agent-daemon"), PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const ctx = makeContext({
    env, home: h, root: env.AD_ROOT, viaLauncher: false, node: "node", resolve: () => null,
    out: (l) => lines.push(String(l)), ask: async () => "", isTTY: () => true, claudeVersion: async () => "2.1.319", rulesExist: () => false, confirmReview: async () => false, lockWaitMs: 50,
  });
  const file = path.join(h, ".claude", "settings.json");
  return { h, env, ctx, lines, file, text: () => lines.join("\n"), settings: () => JSON.parse(fs.readFileSync(file, "utf8")), items: () => readLedger2(env.AD_ROOT).items.filter((i) => i.kind === "allow") };
}

test("the closed set: two tools under the route's prefix, nothing else is ever an allow rule of ad's", () => {
  assert.deepEqual(PLUGIN_RULES, [`mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__wrapup_brief`, `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__wrapup_submit`]);
  assert.deepEqual(PLAIN_RULES, [`mcp__${PRODUCT.mcpServerKey}__wrapup_brief`, `mcp__${PRODUCT.mcpServerKey}__wrapup_submit`]);
  assert.equal(wrapupToolNames().length, 4);
  for (const r of [...PLUGIN_RULES, ...PLAIN_RULES]) assert.equal(isWrapupAllowRule(r), true);
  for (const r of ["Bash(*)", "mcp__plugin_x_y__wrapup_submit", `mcp__${PRODUCT.mcpServerKey}__memory_search`, `mcp__${PRODUCT.mcpServerKey}__wrapup_apply`, "", null, 7]) assert.equal(isWrapupAllowRule(r), false, String(r));
  const item = { kind: "allow", locator: { rule: "Bash(*)" } };
  assert.equal(carriesIdentity(item, "Bash(*)"), false, "a ledger item naming another rule is not ad's to remove");
  assert.equal(carriesIdentity({ kind: "allow", locator: { rule: PLUGIN_RULES[0] } }, PLUGIN_RULES[0]), true);
  assert.equal(carriesIdentity({ kind: "allow", locator: { rule: PLUGIN_RULES[0] } }, PLUGIN_RULES[1]), false);
});

test("setup --allow-wrapup: the two plugin-route rules join the user's list, ledgered; a re-run changes nothing; without the flag nothing is added and the offer says how", async () => {
  const t = home({ model: "opus", permissions: { allow: ["Bash(ls)"], deny: ["Read(.env)"] } });
  assert.equal(await S.setup({ ctx: t.ctx }), 0, t.text());
  assert.deepEqual(t.settings().permissions, { allow: ["Bash(ls)"], deny: ["Read(.env)"] }, "no flag, no rule");
  assert.match(t.text(), /The automatic wrap-up \(after a goodbye\) asks you once per session to use its two tools\. To let it call them without asking: .*setup --allow-wrapup/);
  t.lines.length = 0;
  assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 0, t.text());
  assert.deepEqual(t.settings().permissions, { allow: ["Bash(ls)", ...PLUGIN_RULES], deny: ["Read(.env)"] });
  assert.equal(t.settings().model, "opus");
  assert.doesNotMatch(t.text(), /To let it call them without asking/, "said once, and not when they are there");
  const items = t.items();
  assert.deepEqual(items.map((i) => i.locator.rule).sort(), [...PLUGIN_RULES].sort());
  assert.ok(items.every((i) => i.host === "claude-code" && i.file === t.file && i.preExisted === false && !i.source));
  const bytes = fs.readFileSync(t.file);
  assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 0);
  assert.ok(fs.readFileSync(t.file).equals(bytes), "a second run leaves the file byte for byte");
  assert.match(t.text(), /allow rule .*wrapup_brief already there/);
});

test("setup --allow-wrapup --no-plugin names the plain MCP server's tools; a dry run writes nothing", async () => {
  const t = home({ model: "opus" }, { plugin: false });
  const before = fs.readFileSync(t.file, "utf8");
  assert.equal(await S.setup({ ctx: t.ctx, noPlugin: true, allowWrapup: true, dryRun: true }), 0, t.text());
  assert.equal(fs.readFileSync(t.file, "utf8"), before);
  assert.match(t.text(), /would add the allow rule mcp__agent-daemon-memory__wrapup_brief/);
  assert.equal(await S.setup({ ctx: t.ctx, noPlugin: true, allowWrapup: true }), 0, t.text());
  assert.deepEqual(t.settings().permissions.allow, PLAIN_RULES);
});

test("a rule the user already had stays the user's: uninstall keeps it; the one ad added goes", async () => {
  const t = home({ permissions: { allow: [PLUGIN_RULES[0]] } });
  assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 0, t.text());
  assert.deepEqual(t.settings().permissions.allow, PLUGIN_RULES);
  const pre = Object.fromEntries(t.items().map((i) => [i.locator.rule, i.preExisted]));
  assert.deepEqual(pre, { [PLUGIN_RULES[0]]: true, [PLUGIN_RULES[1]]: false });
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.deepEqual(t.settings().permissions.allow, [PLUGIN_RULES[0]]);
  assert.match(t.text(), /you had it before/);
});

test("setup then uninstall gives the settings file back byte for byte, whatever its layout", async () => {
  const pretty = `${JSON.stringify({ model: "opus", permissions: { allow: ["Bash(ls)"], ask: ["Bash(rm *)"] } }, null, 2)}\n`;
  const variants = {
    pretty,
    "CRLF and a BOM": `﻿${pretty.replace(/\n/g, "\r\n")}`,
    "no permissions": `${JSON.stringify({ model: "opus" }, null, 2)}\n`,
    "empty permissions": '{\n  "permissions": {}\n}\n',
    "empty allow": '{\n  "permissions": { "allow": [] }\n}\n',
    comments: '{\n  // my model\n  "model": "opus", // keep me\n  "permissions": {\n    "allow": [\n      "Bash(ls)" // and me\n    ]\n  }\n}\n',
    minified: '{"model":"opus","permissions":{"allow":["Bash(ls)"]}}',
    tabs: `${JSON.stringify({ model: "opus", permissions: { allow: ["Bash(ls)"] } }, null, "\t")}\n`,
    "trailing commas": '{\n  "permissions": {\n    "allow": [\n      "Bash(ls)",\n    ],\n  },\n}\n',
    "container holding only a comment": '{\n  "permissions": {\n    "allow": [ // none yet\n    ]\n  }\n}\n',
  };
  for (const [name, text] of Object.entries(variants)) {
    const t = home(text, { plugin: false });
    assert.equal(await S.setup({ ctx: t.ctx, noPlugin: true, allowWrapup: true }), 0, `${name}: ${t.text()}`);
    const rules = S.parseSettings(fs.readFileSync(t.file, "utf8")).root.permissions.allow;
    for (const r of PLAIN_RULES) assert.ok(rules.includes(r), `${name}: ${r}`);
    assert.equal(await uninstall({ ctx: t.ctx }), 0, `${name}: ${t.text()}`);
    assert.equal(fs.readFileSync(t.file, "utf8"), text, name);
    assert.equal(t.items().length, 0, name);
  }
});

test("a rule the user removed since is gone, not an error; one that is not in ad's closed set is never removed, whatever the ledger says", async () => {
  const t = home({ permissions: { allow: ["Bash(ls)"] } });
  assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 0, t.text());
  const s = t.settings();
  s.permissions.allow = s.permissions.allow.filter((r) => r !== PLUGIN_RULES[1]);
  fs.writeFileSync(t.file, JSON.stringify(s, null, 2));
  // a ledger item naming another rule (a hand-edited ledger): the setting stays
  const ledger = readLedger2(t.env.AD_ROOT);
  const led = { schemaVersion: 2, items: ledger.items };
  upsertItem(led, { host: "claude-code", kind: "allow", file: t.file, locator: { path: ["permissions", "allow"], rule: "Bash(ls)" }, value: "Bash(ls)", preExisted: false });
  await writeLedger2(t.env.AD_ROOT, led);
  assert.equal(await uninstall({ ctx: t.ctx }), 0, t.text());
  assert.deepEqual(t.settings().permissions.allow, ["Bash(ls)"], "the rule that is not ad's stays; ad's own went");
});

test("setup --allow-wrapup refuses a permissions block it can't add to, and changes nothing", async () => {
  for (const settings of [{ permissions: "all" }, { permissions: { allow: "Bash(ls)" } }]) {
    const t = home(settings);
    assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 2, t.text());
    assert.match(t.text(), /its permissions(\.allow)? isn't (an object|a list)/);
    assert.deepEqual(t.settings().permissions, settings.permissions);
    assert.equal(t.items().length, 0);
  }
});

test("--allow-wrapup without a Claude Code route here says so and adds nothing", async () => {
  const t = home({ model: "opus" }, { plugin: false });
  const before = fs.readFileSync(t.file, "utf8");
  assert.equal(await S.setup({ ctx: t.ctx, allowWrapup: true }), 0, t.text());
  assert.equal(fs.readFileSync(t.file, "utf8"), before);
  assert.match(t.text(), /--allow-wrapup: Claude Code isn't set up here/);
});

// Codex ----------------------------------------------------------------------------------------------------------

test("Codex keeps the typed wrap-up only: the route exists for Claude Code, but setup writes no Stop, SessionEnd or PreCompact hook for Codex", async () => {
  // The routes exist for both hosts (hosts.mjs lists SessionEnd), but W0 of 13 is no-go for Codex: Stop was not re-run on a
  // live 0.174 and SessionEnd was never spiked. Nothing is written for them until a live spike says go.
  const codexEvents = R.routesFor(S.setupSteps(), "codex").map((r) => r.hostEvent);
  for (const e of ["Stop", "SessionEnd", "PreCompact"]) assert.ok(!codexEvents.includes(e), `${e} is not in Codex's setup routes`);
  const claudeEvents = R.routesFor([...S.setupSteps(), ...R.WRAPUP_STEPS], "claude").map((r) => r.hostEvent);
  for (const e of ["Stop", "SessionEnd", "PreCompact"]) assert.ok(claudeEvents.includes(e), `${e} is in Claude Code's`);
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-allow-codex-"));
  made.push(h);
  fs.mkdirSync(path.join(h, ".codex"), { recursive: true });
  const env = { HOME: h, USERPROFILE: h, CODEX_HOME: path.join(h, ".codex"), CLAUDE_CONFIG_DIR: path.join(h, ".claude-none"), AD_ROOT: path.join(h, ".agent-daemon"), PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const ctx = makeContext({ env, home: h, root: env.AD_ROOT, viaLauncher: false, node: "node", resolve: () => null, out: (l) => lines.push(String(l)), ask: async () => "", isTTY: () => true, claudeVersion: async () => "2.1.319", rulesExist: () => false, confirmReview: async () => false, lockWaitMs: 50 });
  assert.equal(await S.setup({ ctx, hosts: ["codex"] }), 0, lines.join("\n"));
  const hooks = JSON.parse(fs.readFileSync(path.join(h, ".codex", "hooks.json"), "utf8")).hooks;
  // (PreToolUse is not written on Windows: each hook starts a shell there)
  for (const e of Object.keys(hooks)) assert.ok(["PreToolUse", "SessionStart", "UserPromptSubmit"].includes(e), `${e} is not one of the memory hooks`);
  assert.ok(hooks.SessionStart && hooks.UserPromptSubmit);
  // the typed command is what Codex has: its skill is written and is invoked as $agent-daemon-memory-wrap-up
  assert.equal(codexSkillName("wrap-up"), "agent-daemon-memory-wrap-up");
  assert.equal(invocation("codex", "wrap-up"), "$agent-daemon-memory-wrap-up");
  assert.ok(fs.existsSync(path.join(h, ".codex", "skills", "agent-daemon-memory-wrap-up", "SKILL.md")));
  assert.doesNotMatch(lines.join("\n"), /--allow-wrapup/, "the allow offer is Claude Code's");
});
