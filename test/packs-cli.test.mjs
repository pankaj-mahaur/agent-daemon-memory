// packs-2 P0.3: the `packs` command line (src/packs/cli.mjs): status, off, config; the launcher verb and the plugin's server/packs.mjs.
// What needs the dialog code is in packs-cli-dialog.test.mjs (it uses the armed gate stand-ins and runs in your own terminal and nightly).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PACK_SETTING_KEYS } from "../src/packs/settings.mjs";
import { PACKS_USAGE, optOutCommand, packsMain, packsStatus, renderStatus } from "../src/packs/cli.mjs";
import { writeRecord } from "../src/packs/store.mjs";
import { CODEX_LIMITS } from "../src/packs/group-state.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { tempHomeEnv, cleanup, tmpDir } from "../testkit/verify-fixtures.mjs";

after(cleanup);
const hosts = await import("../scripts/build-host-packages.mjs");
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * A fresh home and ad root; env for in-process calls (a plain object: the command reads it, never process.env). The process's own HOME
 * follows, so the root named by AD_ROOT is the account's default root and an agent's shell honours it too.
 */
function fixture() {
  const { home, env } = tempHomeEnv();
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  const root = env.AD_ROOT;
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { home, env, root };
}
async function run(argv, f, extra = {}) {
  const out = [];
  const err = [];
  const code = await packsMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env: f.env, home: f.home, cwd: f.home, ...extra });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("status: every switch with its value, default and opt-out command, plus the data, the lines and the Codex limits", async () => {
  const f = fixture();
  const r = await run(["status"], f);
  assert.equal(r.code, 0, r.err);
  for (const key of PACK_SETTING_KEYS) {
    assert.ok(r.out.includes(key), `${key} is listed`);
    assert.ok(r.out.includes(optOutCommand(key)), `${key}: ${optOutCommand(key)}`);
  }
  assert.equal(optOutCommand("packs.enabled"), "packs off");
  assert.match(r.out, /packs\.enabled\s+on\s+on\s+packs off/);
  assert.match(r.out, /evolve\.log\s+on\s+on\s+packs config evolve\.log=off/);
  assert.match(r.out, /Data: nothing recorded yet/);
  assert.match(r.out, /Session-start lines:/);
  for (const l of CODEX_LIMITS) assert.ok(r.out.includes(l));
  assert.match(r.out, /\/hooks/, "the one-time trust step is named");
  assert.match(r.out, /own terminal/);
});

test("status --json is the same facts as data", async () => {
  const f = fixture();
  const r = await run(["status", "--json"], f);
  const j = JSON.parse(r.out);
  assert.equal(j.enabled, true);
  assert.deepEqual(j.switches.map((s) => s.key), PACK_SETTING_KEYS);
  assert.ok(j.switches.every((s) => s.optOut && s.default && s.value));
  assert.equal(j.integrity.status, "empty");
  assert.ok(j.surface.claude.state && j.surface.codex.state);
  assert.equal((await run(["status", "--bogus"], f)).code, 2);
});

test("status: a switch that is not at its default shows its source; packs off shows as OFF", async () => {
  const f = fixture();
  writeSealedPackSettings(f.root, { "packs.enabled": "off", "evolve.log": "off" });
  const s = await packsStatus({ env: f.env, home: f.home, cwd: f.home });
  assert.equal(s.enabled, false);
  assert.match(renderStatus(s), /packs: OFF/);
  assert.match(renderStatus(s), /evolve\.log\s+off \(settings\)/);
  const env2 = { ...f.env, AD_HANDOFF_INJECT: "off" };
  const s2 = await packsStatus({ env: env2, home: f.home, cwd: f.home });
  assert.match(renderStatus(s2), /handoff\.inject\s+off \(env\)/);
});

test("status: a swapped key reads as 'integrity failed, key changed', and says what that means", async () => {
  const f = fixture();
  writeRecord(f.root, "plans", "proj-1", "plan-1", { format: 1, id: "plan-1", title: "x" });
  assert.equal((await packsStatus({ env: f.env, home: f.home, cwd: f.home })).integrity.status, "ok");
  const key = path.join(f.root, "memory", "pack-agent.key");
  fs.writeFileSync(key, Buffer.alloc(32, 7), { mode: 0o600 });
  const r = await run(["status"], f);
  assert.match(r.out, /Data: integrity failed, key changed/);
  assert.match(r.out, /none of the 1 record verifies/);
});

test("status: a settings file whose loosening is ignored is said so", async () => {
  const f = fixture();
  fs.writeFileSync(path.join(f.root, "memory", "pack-settings.json"), JSON.stringify({ "evolve.log": "snippets" }));
  const r = await run(["status"], f);
  assert.match(r.out, /Settings: the settings file is not sealed/);
  assert.match(r.out, /evolve\.log\s+on\s+on/, "and the value still reads as the default");
});

test("usage: no argument is exit 2, help is 0, an unknown command and bad config arguments are 2 with the usage", async () => {
  const f = fixture();
  assert.deepEqual([await run([], f)].map((r) => [r.code, r.out]), [[2, PACKS_USAGE]]);
  assert.deepEqual([await run(["help"], f)].map((r) => [r.code, r.out]), [[0, PACKS_USAGE]]);
  for (const argv of [["frobnicate"], ["off", "now"], ["config", "evolve.log"], ["config", "nope=1"], ["config", "evolve.log=sometimes"], ["config", "=x"]]) {
    const r = await run(argv, f);
    assert.equal(r.code, 2, argv.join(" "));
    assert.ok(r.err.length > 0, argv.join(" "));
  }
  assert.match((await run(["config", "evolve.log=sometimes"], f)).err, /evolve\.log takes off, on, snippets/);
  assert.match((await run(["config", "nope=1"], f)).err, /unknown switch "nope"/);
  assert.ok(!fs.existsSync(path.join(f.root, "memory", "pack-settings.json")), "a refused call writes nothing");
});

test("config with no argument lists the values; tightening is free and sealed; the table follows", async () => {
  const f = fixture();
  const list = await run(["config"], f);
  assert.equal(list.code, 0);
  assert.match(list.out, /^switch\s+value/);
  assert.ok(!list.out.includes("Data:"));
  const r = await run(["config", "handoff.inject=off", "map.inject=off", "evolve.log=off"], f);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /handoff\.inject=off/);
  assert.match(r.out, /map\.inject=off/);
  const j = JSON.parse((await run(["status", "--json"], f)).out);
  const val = (k) => j.switches.find((s) => s.key === k).value;
  assert.equal(val("handoff.inject"), "off");
  assert.equal(val("map.inject"), "off");
  assert.equal(val("evolve.log"), "off");
  // the file is sealed (a hand-edit that loosens it reads as the default)
  const file = path.join(f.root, "memory", "pack-settings.json");
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(typeof rec.mac, "string");
  assert.equal((fs.statSync(file).mode & 0o777).toString(8), process.platform === "win32" ? (fs.statSync(file).mode & 0o777).toString(8) : "600");
});

test("config plan.gate: the switch of an older version is accepted, does nothing and says so, from any shell; other pairs of the call still apply", async () => {
  const f = fixture();
  for (const v of ["off", "warn", "block", "auto"]) {
    const r = await run(["config", `plan.gate=${v}`], f);
    assert.deepEqual([r.code, r.err], [0, ""], v);
    assert.match(r.out, /^plan\.gate: there is no plan gate any more, so this switch does nothing$/);
  }
  assert.ok(!fs.existsSync(path.join(f.root, "memory", "pack-settings.json")), "nothing written");
  assert.equal((await run(["config", "plan.gate=off", "map.inject=off"], f)).code, 0);
  const j = JSON.parse((await run(["status", "--json"], f)).out);
  assert.equal(j.switches.find((s) => s.key === "map.inject").value, "off");
  assert.equal(j.switches.some((s) => s.key === "plan.gate"), false);
});

test("a loosening without the user's own terminal and dialog changes nothing (here: no terminal, or an agent's shell)", async () => {
  const f = fixture();
  for (const argv of [["off"], ["config", "evolve.log=snippets"], ["config", "handoff.inject=off", "evolve.research=web"]]) {
    const r = await run(argv, f);
    assert.equal(r.code, 2, argv.join(" "));
    assert.match(r.err, /nothing changed/, r.err);
    assert.match(r.err, /user's decision|interactive terminal|terminal/, r.err);
  }
  assert.ok(!fs.existsSync(path.join(f.root, "memory", "pack-settings.json")), "nothing written, not even the tightening in the same call");
  assert.ok(!fs.existsSync(path.join(f.root, "memory", "wrapup.key")), "and no key made for a refused write");
});

test("the launcher verb: `agent-daemon-memory packs status` and the bin script run the same command with a temp home", () => {
  const { env } = tempHomeEnv();
  fs.mkdirSync(env.AD_ROOT, { recursive: true });
  for (const args of [[path.join(REPO, "bin", "packs.mjs"), "status"], [path.join(REPO, "src", "memory-install", "cli.mjs"), "packs", "status"]]) {
    const r = spawnSync(process.execPath, args, { cwd: env.HOME, env, encoding: "utf8", timeout: 60_000, windowsHide: true });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /packs\.enabled\s+on\s+on\s+packs off/);
  }
  const bad = spawnSync(process.execPath, [path.join(REPO, "bin", "packs.mjs"), "config", "nope=1"], { cwd: env.HOME, env, encoding: "utf8", windowsHide: true });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown switch/);
});

test("the built plugin tree ships server/packs.mjs and it runs offline (status, and a refused loosening)", () => {
  const out = tmpDir("ad-packs-build-");
  const { built } = hosts.build({ out, targets: ["claude-code"] });
  const plugin = path.join(built["claude-code"], "plugins", hosts.NAME);
  const entry = path.join(plugin, "server", "packs.mjs");
  assert.ok(fs.existsSync(entry));
  assert.ok(hosts.SERVER_ENTRIES.includes("bin/packs.mjs"));
  const { env } = tempHomeEnv();
  fs.mkdirSync(env.AD_ROOT, { recursive: true });
  const r = spawnSync(process.execPath, [entry, "status"], { cwd: env.HOME, env, encoding: "utf8", timeout: 60_000, windowsHide: true });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Codex limits:/);
  const off = spawnSync(process.execPath, [entry, "off"], { cwd: env.HOME, env, encoding: "utf8", timeout: 60_000, windowsHide: true });
  assert.equal(off.status, 2);
  assert.match(off.stderr, /nothing changed/);
  assert.ok(!fs.existsSync(path.join(env.AD_ROOT, "memory", "pack-settings.json")));
});

test("the typed /agent-daemon-memory:packs command: one help command, explicit-only, runs only `status`, sends the user's own terminal for off and config", async () => {
  const { COMMANDS, renderCommandSkill } = await import("../src/memory-install/command-skills.mjs");
  assert.ok(COMMANDS.includes("packs"));
  assert.ok(COMMANDS.length <= 15, `${COMMANDS.length} typed commands`);
  const [skill] = renderCommandSkill("claude-code", "packs", { version: "9.9.9" });
  assert.match(skill.text, /disable-model-invocation: true/);
  assert.match(skill.text, /allowed-tools: Bash\(node "\$\{CLAUDE_PLUGIN_ROOT\}\/server\/packs\.mjs" status:\*\)/);
  assert.ok(!/allowed-tools:[^\n]*(?:packs\.mjs"\)|packs\.mjs":)/.test(skill.text), "not the whole program: only status");
  assert.match(skill.text, /npx -y agent-daemon-memory@9\.9\.9 packs off/);
  assert.match(skill.text, /own terminal/);
  const codex = renderCommandSkill("codex", "packs", { version: "9.9.9", launcher: "/x/launch.mjs" });
  assert.match(codex[0].text, /node "\/x\/launch\.mjs" packs status/);
  assert.ok(codex.some((f) => f.path === "agents/openai.yaml"));
  assert.throws(() => renderCommandSkill("codex", "packs", { version: "9.9.9" }), /launcher/);
});

test("status says 'wired' while no pack has a line, drops it once one does, and names what else a line needs", async () => {
  const f = fixture();
  // the plugin is on, so Claude Code's side is "shows" (the wiring is there)
  fs.mkdirSync(path.join(f.home, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(f.home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "agent-daemon-memory@agent-daemon": true } }));
  const handoffPack = await import("../src/packs/handoff/index.mjs");
  // (the plan and map packs have a line: take every pack's out for the "no pack has a line" half, and put them back)
  const { PACKS } = await import("../src/packs/registry.mjs");
  const taken = PACKS.map((p) => [p.sessionLines, p.sessionLines.splice(0)]);
  let none;
  try {
    none = await run(["status"], f);
  } finally {
    for (const [arr, lines] of taken) arr.push(...lines);
  }
  assert.match(none.out, /Claude Code: [^\n]*wired, no pack has a line yet/);
  assert.match(none.out, /A line shows only when recall is on for the project and its switch is on \(handoff\.inject, map\.inject\)/);
  const line = { slot: "handoff", run: async () => null };
  handoffPack.sessionLines.push(line);
  try {
    const some = await run(["status"], f);
    assert.ok(!/wired, no pack has a line yet/.test(some.out), some.out);
  } finally {
    handoffPack.sessionLines.splice(handoffPack.sessionLines.indexOf(line), 1);
  }
});

test("status: Codex with no hooks file is 'not set up', not 'shows'; with one it shows once trusted", async () => {
  const f = fixture();
  const none = JSON.parse((await run(["status", "--json"], f)).out);
  assert.equal(none.surface.codex.state, "not-set-up");
  assert.match(none.surface.codex.note, /no Codex hooks here/);
  const dir = path.join(f.home, ["." + "cod", "ex"].join(""));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "hooks.json"), "{}");
  const some = JSON.parse((await run(["status", "--json"], f)).out);
  assert.equal(some.surface.codex.state, "shows");
});

test("config with several keys is one sealed write: one epoch step, all applied; a bad key anywhere applies none", async () => {
  const f = fixture();
  const r = await run(["config", "handoff.inject=off", "map.inject=off", "evolve.log=off"], f);
  assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, "hooks", "pack-settings-epoch.json"), "utf8")).epoch, 1, "one epoch step for the whole call");
  const { setPackSettings } = await import("../src/packs/settings-write.mjs");
  const before = fs.readFileSync(path.join(f.root, "memory", "pack-settings.json"), "utf8");
  assert.throws(() => setPackSettings([["map.inject", "on"], ["nope", "x"]], { env: f.env }), /unknown pack setting nope/);
  assert.throws(() => setPackSettings([["map.inject", "off"], ["evolve.log", "sometimes"]], { env: f.env }), /evolve\.log takes/);
  assert.equal(fs.readFileSync(path.join(f.root, "memory", "pack-settings.json"), "utf8"), before, "nothing applied");
  assert.throws(() => setPackSettings([], { env: f.env }), /no switch/);
});
