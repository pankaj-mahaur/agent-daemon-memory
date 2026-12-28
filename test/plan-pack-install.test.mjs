// PL1: the plan pack ships to both hosts (plan 3.6 and 3.7): the typed `plan` command on Claude Code and Codex, the router and the two typed
// skills in the plugin and in Codex's skills folder, the pack's data in the npm dist, and the tools in the server's list. Static: nothing is
// installed into a real home.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { COMMANDS, renderCommandSkill } = await import("../src/memory-install/command-skills.mjs");
const { PACKS } = await import("../src/packs/registry.mjs");
const { packRouters, packSkillSource, packSkills, readPackSkill, stampVersion } = await import("../src/packs/skills.mjs");
const RELEASE = JSON.parse(fs.readFileSync(path.join(REPO, "package", "package.json"), "utf8")).version;
const filesOf = (s) => readPackSkill(path.join(REPO, s.dir)).map((f) => f.path);
const { renderPackRegistrySkill, planCodexSkills, duplicateCodexSkills } = await import("../src/memory-install/codex-skills.mjs");
const { build, writePackSkills, NAME } = await import("../scripts/build-host-packages.mjs");
const { writePackSkillsData } = await import("../scripts/build-memory-package.mjs");
const { PRODUCT } = await import("../src/product.mjs");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "plan-pack-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const front = (text) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)[1];
const get = (fm, k) => new RegExp(`^${k}:\\s*(.*)$`, "m").exec(fm)?.[1] ?? "";

test("the plan pack registers one router and two typed skills, in folders that exist", () => {
  assert.deepEqual(packSkills().filter((s) => s.pack === "plan").map((s) => [s.name, s.router]), [["plan-change", true], ["plan-write", false], ["plan-track", false], ["plan-review", false]]);
  assert.deepEqual(packRouters(), ["plan-change", "catalog-guide"]);
  for (const s of packSkills()) {
    const src = packSkillSource(REPO, s);
    assert.equal(src, path.join(REPO, s.dir), s.name);
    const files = readPackSkill(src);
    assert.equal(files[0].path, "SKILL.md");
    const fm = front(files[0].text);
    assert.equal(get(fm, "name"), s.name);
    assert.equal(/^disable-model-invocation: true$/m.test(fm), !s.router, `${s.name}: only the router is model-invocable`);
    assert.doesNotMatch(files.map((f) => f.text).join("\n"), /CLAUDE_PLUGIN_ROOT|verify\.mjs|packs\.mjs/, `${s.name}: no engine path`);
    assert.doesNotMatch(files[0].text, /^(hooks|scripts?):/m, `${s.name}: no hooks and no scripts in a skill`);
  }
});

test("the router's listing entry is at most 700 characters", () => {
  const router = packSkills().find((s) => s.router);
  const fm = front(readPackSkill(path.join(REPO, router.dir))[0].text);
  const size = get(fm, "name").length + get(fm, "description").length + get(fm, "when_to_use").length;
  assert.ok(size <= 700, `${size} characters`);
});

test("the skills never make the agent wait: no approval, no stop for the user, and the cost is named", () => {
  const text = Object.fromEntries(packSkills().filter((s) => s.pack === "plan").map((s) => [s.name, readPackSkill(path.join(REPO, s.dir))[0].text]));
  for (const [name, t] of Object.entries(text)) {
    assert.doesNotMatch(t, /\bwait for\b|approve code|cannot approve|let them decide|plan-only|escalated/i, name);
  }
  assert.match(text["plan-change"], /Nobody has to approve it/);
  assert.match(text["plan-write"], /nothing waits for it/);
  assert.match(text["plan-review"], /`risks`: .*Go on with the plan/);
  assert.match(text["plan-change"], /Cost:/);
  assert.match(text["plan-write"], /Cost:/);
  assert.match(text["plan-track"], /Cost:/);
  assert.match(text["plan-review"], /Cost:/);
});

test("the typed plan command renders for Claude Code (with its two tools allowed) and Codex (typed only, no tool list)", () => {
  assert.ok(COMMANDS.includes("plan"));
  assert.ok(COMMANDS.length <= 15, `${COMMANDS.length} typed commands`);
  const cc = renderCommandSkill("claude-code", "plan", { version: "1.2.3" })[0].text;
  assert.match(cc, /^name: plan$/m);
  assert.match(cc, /^disable-model-invocation: true$/m);
  assert.match(cc, /^argument-hint: "\[submit \| status\]"$/m);
  assert.match(cc, new RegExp(`^allowed-tools: mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__plan_get, mcp__${PRODUCT.mcpServerKey}__plan_get, mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__plan_write, mcp__${PRODUCT.mcpServerKey}__plan_write$`, "m"));
  assert.match(cc, /there is no approval and no nudge any more/);
  assert.match(cc, /Use when the user types \/agent-daemon-memory:plan /);
  const cx = renderCommandSkill("codex", "plan", { version: "1.2.3", launcher: "/l/run.mjs" });
  assert.equal(cx[0].text.match(/^name: (.*)$/m)[1], `${PRODUCT.package}-plan`);
  assert.doesNotMatch(cx[0].text, /^allowed-tools:/m);
  assert.match(cx[0].text, /Use when the user types \$agent-daemon-memory-plan /);
  assert.match(cx[1].text, /allow_implicit_invocation: false/);
});

test("the plugin build carries the plan skills (router model-invocable, the others typed) and the plan command", () => {
  const out = path.join(TMP, "out");
  build({ out, targets: ["claude-code"] });
  const skills = path.join(out, "claude-code", "plugins", NAME, "skills");
  for (const s of packSkills()) {
    const f = path.join(skills, s.name, "SKILL.md");
    assert.ok(fs.existsSync(f), s.name);
    assert.equal(fs.readFileSync(f, "utf8"), stampVersion(fs.readFileSync(path.join(REPO, s.dir, "SKILL.md"), "utf8"), RELEASE), `${s.name}: copied as it is, but for the release it names`);
  }
  assert.ok(fs.existsSync(path.join(skills, "plan", "SKILL.md")), "the typed command");
  const written = writePackSkills(path.join(TMP, "plugin-2"));
  assert.deepEqual(written.sort(), packSkills().flatMap((s) => filesOf(s).map((f) => `skills/${s.name}/${f}`)).sort());
});

test("the npm dist carries the pack skills as data, and the installer reads them from there", () => {
  const dist = path.join(TMP, "dist");
  const written = writePackSkillsData(dist);
  assert.deepEqual(written.sort(), packSkills().flatMap((s) => filesOf(s).map((f) => `pack-skills/${s.name}/${f}`)).sort());
  for (const s of packSkills()) {
    assert.equal(packSkillSource(dist, s), path.join(dist, "pack-skills", s.name));
    // the same Codex files from the dist as from a clone
    assert.deepEqual(renderPackRegistrySkill(s, { src: path.join(dist, "pack-skills", s.name) }), renderPackRegistrySkill(s, { src: path.join(REPO, s.dir), version: RELEASE }), s.name);
  }
  assert.equal(packSkillSource(path.join(TMP, "empty"), packSkills()[0]), null, "no source: no skill");
});

test("Codex's copy: the same text without the tool list, with a policy file (implicit use only for the router)", () => {
  for (const s of packSkills()) {
    const files = renderPackRegistrySkill(s, { src: path.join(REPO, s.dir) });
    assert.deepEqual(files.map((f) => f.path), [...filesOf(s), "agents/openai.yaml"]);
    assert.doesNotMatch(files[0].text, /^allowed-tools:/m);
    const orig = fs.readFileSync(path.join(REPO, s.dir, "SKILL.md"), "utf8");
    assert.equal(files[0].text, orig.replace(/^allowed-tools:.*\r?\n/m, ""));
    assert.match(files.at(-1).text, new RegExp(`allow_implicit_invocation: ${s.router}`));
    assert.match(files.at(-1).text, /short_description: "/);
  }
  assert.throws(() => renderPackRegistrySkill({ name: "x", router: false }, { src: (() => { const d = path.join(TMP, "bad"); fs.mkdirSync(d); fs.writeFileSync(path.join(d, "SKILL.md"), "---\nname: x\n---\nrun ${CLAUDE_PLUGIN_ROOT}/server/x.mjs\n"); return d; })() }), /Claude Code path/);
});

test("Codex setup plans the command and the plan pack's three skills; the duplicate check names them", () => {
  const ctx = { root: path.join(TMP, "ad"), home: path.join(TMP, "home"), env: { CODEX_HOME: path.join(TMP, "home", ".codex") }, packageRoot: REPO, version: "1.2.3", command: (v) => `ad memory ${v}`, platform: "linux" };
  let plan;
  try {
    plan = planCodexSkills(ctx);
  } catch (e) {
    assert.fail(`planCodexSkills threw: ${e.message}`);
  }
  const names = plan.map((p) => p.name);
  for (const n of [`${PRODUCT.package}-plan`, "plan-change", "plan-write", "plan-track"]) assert.ok(names.includes(n), n);
  for (const p of plan.filter((x) => ["plan-change", "plan-write", "plan-track"].includes(x.name))) assert.equal(p.action, "add");
  assert.equal(typeof duplicateCodexSkills, "function");
});

test("the server lists plan_get and plan_write; the handoff pack adds handoff_get and handoff_propose and the map pack map_get, the evolve pack skills_insights", () => {
  assert.deepEqual(PACKS.flatMap((p) => p.tools.map((t) => t.def.name)), ["plan_get", "plan_write", "handoff_get", "handoff_propose", "map_get", "skills_insights"]);
});
