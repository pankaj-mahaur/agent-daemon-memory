// Verification pack, the whole install flow for the second host (plan P8): setup installs
// the typed commands and the pack's six skills and the guard's hook entry; doctor's verify
// rows are green; uninstall removes the skill folders and the hook entry and leaves the
// verify state (data) on disk, saying so; --purge-data removes that state too, only after
// the typed confirmation, and never a file beside it. Temp homes only.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { makeContext, uninstall } = await import("../src/memory-install/install.mjs");
const S = await import("../src/memory-install/setup.mjs");
const D = await import("../src/memory-install/doctor-verify.mjs");
const { codexConfigFile, codexHooksFile } = await import("../src/memory-install/setup-codex.mjs");
const { PRODUCT } = await import("../src/product.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const PACK = ["verify-change", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"];
const COMMANDS = ["remember", "recall", "report", "forget", "restore", "mode", "wrap-up", "verify-run", "verify-report", "verify-plan", "verify-trust", "packs", "plan", "map"].map((c) => `${PRODUCT.package}-${c}`);
const PLAN_PACK = ["plan-change", "plan-write", "plan-track"];
const MAP_PACK = ["map-write"];
const EVOLVE_PACK = ["skill-evolve"];
const CATALOG_PACK = ["catalog-guide", "catalog-find", "catalog-install"];

function home(answer = "") {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-vp-flow-"));
  made.push(h);
  const codex = path.join(h, ".codex");
  fs.mkdirSync(codex, { recursive: true });
  fs.writeFileSync(path.join(codex, "config.toml"), 'model = "gpt-5"\n');
  const adRoot = path.join(h, ".agent-daemon");
  const env = { HOME: h, USERPROFILE: h, CODEX_HOME: codex, CLAUDE_CONFIG_DIR: path.join(h, ".claude-none"), AD_ROOT: adRoot, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const asked = [];
  const ctx = makeContext({
    env, home: h, root: adRoot, viaLauncher: true, platform: "linux",
    resolve: () => null, out: (l) => lines.push(String(l)), ask: async (q) => (asked.push(String(q)), answer),
    isTTY: () => true, claudeVersion: async () => "2.1.319", rulesExist: () => false, confirmReview: async () => false, lockWaitMs: 50,
  });
  return { h, env, ctx, lines, asked, text: () => lines.join("\n"), adRoot, dir: (n) => path.join(codex, "skills", n) };
}
const seedState = (t) => {
  const dir = path.join(t.adRoot, "verify", "proj-0123456789");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "last-summary.md"), "summary\n");
  fs.writeFileSync(path.join(t.adRoot, "verify", "settings.json"), JSON.stringify({ guard: "on", recorder: "off" }));
  fs.writeFileSync(path.join(t.adRoot, "unrelated.txt"), "not verify state\n");
  return path.join(t.adRoot, "verify");
};
const hookText = (t) => [codexConfigFile(t.ctx), codexHooksFile(t.ctx)].filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");

test("setup installs the commands, the six pack skills and the guard entry; doctor's rows are green", async () => {
  const t = home();
  assert.equal(await S.setup({ ctx: t.ctx, hosts: ["codex"] }), 0, t.text());
  for (const n of COMMANDS) assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation: false/, `${n}: typed only`);
  for (const n of PACK) {
    assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), new RegExp(`allow_implicit_invocation: ${n === "verify-change"}`), `${n}: only the router is model-invocable`);
    assert.ok(fs.existsSync(path.join(t.dir(n), ".ad-skill.json")), `${n}: marked`);
  }
  for (const n of PLAN_PACK) {
    assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), new RegExp(`allow_implicit_invocation: ${n === "plan-change"}`), `${n}: only the plan router is model-invocable`);
    assert.ok(fs.existsSync(path.join(t.dir(n), ".ad-skill.json")), `${n}: marked`);
    assert.doesNotMatch(fs.readFileSync(path.join(t.dir(n), "SKILL.md"), "utf8"), /allowed-tools|CLAUDE_PLUGIN_ROOT/, `${n}: nothing of Claude Code's in Codex's copy`);
  }
  for (const n of [...MAP_PACK, ...EVOLVE_PACK]) {
    assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation: false/, `${n}: typed only`);
    assert.ok(fs.existsSync(path.join(t.dir(n), ".ad-skill.json")), `${n}: marked`);
  }
  for (const n of CATALOG_PACK) {
    assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), new RegExp(`allow_implicit_invocation: ${n === "catalog-guide"}`), `${n}: only the catalog router is model-invocable`);
    assert.doesNotMatch(fs.readFileSync(path.join(t.dir(n), "SKILL.md"), "utf8"), /__RELEASE_VERSION__/, `${n}: the release is stamped in`);
  }
  assert.ok(fs.existsSync(path.join(t.dir("verify-tests"), "references", "unit.md")), "references come along");
  const skill = fs.readFileSync(path.join(t.dir("verify-change"), "SKILL.md"), "utf8");
  assert.ok(skill.includes(`node "${path.join(t.adRoot, "memory", "launch", "run.mjs").replace(/\\/g, "/")}" verify plan`), "the engine is the launcher's verify verb");
  assert.doesNotMatch(skill, /CLAUDE_PLUGIN_ROOT/);
  seedState(t);
  const rows = D.verifyChecks(t.ctx);
  const row = (code) => rows.find((r) => r.code === code && (r.host === "codex" || !r.host));
  assert.deepEqual([row("verify.skills").ok, row("verify.guard").ok, row("verify.settings").ok, row("verify.state").ok], [true, true, true, true], JSON.stringify(rows.map((r) => [r.code, r.ok, r.note])));
  assert.match(row("verify.skills").note, /^6\/6 pack skills current in /);
});

test("uninstall removes the pack skill folders and the guard entry, keeps the verify state and says so", async () => {
  const t = home();
  assert.equal(await S.setup({ ctx: t.ctx, hosts: ["codex"] }), 0, t.text());
  const state = seedState(t);
  assert.match(hookText(t), /tool\.before/, "the guard's entry is installed");
  t.lines.length = 0;
  assert.equal(await uninstall({ ctx: t.ctx, hosts: ["codex"] }), 0, t.text());
  for (const n of [...COMMANDS, ...PACK, ...PLAN_PACK, ...MAP_PACK, ...EVOLVE_PACK, ...CATALOG_PACK]) assert.ok(!fs.existsSync(t.dir(n)), `${n} removed`);
  assert.doesNotMatch(hookText(t), /tool\.before|tool\.after/, "the guard entry is gone");
  assert.ok(fs.existsSync(path.join(state, "proj-0123456789", "last-summary.md")), "state is data: kept without --purge-data");
  assert.match(t.text(), /Left on disk:[\s\S]*\/verify[^\n]*verification summaries, evidence and settings \(remove with uninstall --purge-data\)/);
  assert.equal(t.asked.length, 0, "no purge, no question");
});

test("--purge-data removes the verify state only after the typed confirmation, and nothing beside it", async () => {
  // Not confirmed: kept.
  const no = home("no");
  assert.equal(await S.setup({ ctx: no.ctx, hosts: ["codex"] }), 0, no.text());
  seedState(no);
  no.lines.length = 0;
  assert.notEqual(await uninstall({ ctx: no.ctx, hosts: ["codex"], purgeData: true }), 0, no.text());
  assert.ok(fs.existsSync(path.join(no.adRoot, "verify", "settings.json")), "not confirmed: the verify state stays");
  assert.match(no.text(), /Not confirmed: memory data kept\./);
  assert.match(no.asked.join("\n"), /everything verification kept \(summaries, evidence, settings\)/, "the prompt names the verify state");

  // Confirmed: the state goes, the unrelated file beside it stays, the skills are gone too.
  const yes = home("delete my memory");
  assert.equal(await S.setup({ ctx: yes.ctx, hosts: ["codex"] }), 0, yes.text());
  seedState(yes);
  yes.lines.length = 0;
  assert.equal(await uninstall({ ctx: yes.ctx, hosts: ["codex"], purgeData: true }), 0, yes.text());
  assert.ok(!fs.existsSync(path.join(yes.adRoot, "verify")), "the verify state is deleted");
  assert.equal(fs.readFileSync(path.join(yes.adRoot, "unrelated.txt"), "utf8"), "not verify state\n", "a file beside it is never touched");
  for (const n of PACK) assert.ok(!fs.existsSync(yes.dir(n)), n);
  assert.match(yes.text(), /Memory data and verification state deleted\./);
  assert.doesNotMatch(yes.text(), /Left on disk:[\s\S]*verification summaries/);
});

test("with the recorder on at setup, uninstall removes its tool.after entry too, and a plain uninstall keeps the settings", async () => {
  const t = home();
  fs.mkdirSync(path.join(t.adRoot, "verify"), { recursive: true });
  fs.writeFileSync(path.join(t.adRoot, "verify", "settings.json"), JSON.stringify({ guard: "on", recorder: "on" }));
  assert.equal(await S.setup({ ctx: t.ctx, hosts: ["codex"] }), 0, t.text());
  assert.match(hookText(t), /tool\.after/, "the recorder's entry is installed");
  assert.match(hookText(t), /tool\.before/, "and the guard's");
  const rows = D.verifyChecks(t.ctx);
  assert.equal(rows.find((r) => r.code === "verify.recorder" && r.host === "codex")?.ok, true, JSON.stringify(rows.map((r) => [r.code, r.ok, r.note])));
  t.lines.length = 0;
  assert.equal(await uninstall({ ctx: t.ctx, hosts: ["codex"] }), 0, t.text());
  assert.doesNotMatch(hookText(t), /tool\.before|tool\.after/, "both entries are gone");
  assert.ok(fs.existsSync(path.join(t.adRoot, "verify", "settings.json")), "the settings are data: kept without --purge-data");
});
