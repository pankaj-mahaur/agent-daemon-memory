// packs-2 E1: the skill-description index. Built only at session start (the tail hook), rebuilt only when the stat signature of the skill
// folders changes, read (never built) by the prompt hook. Four folders feed it: project, user, plugin, Codex.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { INDEX_FORMAT, indexAgeMinutes, readIndex, refreshIndex, skillRoots } from "../src/packs/skill-index.mjs";
import { promptObserver, refreshTail } from "../src/packs/evolve/hooks.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture();
  fixtures.push(f);
  return f;
};
after(() => fixtures.forEach((f) => f.cleanup()));
const build = (f, extra = {}) => refreshIndex({ root: f.root, projectKey: f.projectKey, cwd: f.project, env: { ...f.env, ...extra } });
const idx = (f) => readIndex({ root: f.root, projectKey: f.projectKey });

test("the index lists skills from the project, user, plugin and Codex folders, with trigger words and versions, never a body", () => {
  const f = fresh();
  f.skill("proj-skill", "Use when the project thing happens in the build", { scope: "project" });
  f.skill("user-skill", "Use when the user thing happens", { version: "4" });
  const pluginRoot = path.join(f.tmp, "plugin");
  fs.mkdirSync(path.join(pluginRoot, "skills", "plug-skill"), { recursive: true });
  fs.writeFileSync(path.join(pluginRoot, "skills", "plug-skill", "SKILL.md"), "---\nname: plug-skill\ndescription: Use when plugin things\nwhen_to_use: when the \"plugin trigger phrase\" is said\n---\nSECRET BODY WORDS\n");
  fs.mkdirSync(path.join(f.home, ".codex", "skills", "codex-skill"), { recursive: true });
  fs.writeFileSync(path.join(f.home, ".codex", "skills", "codex-skill", "SKILL.md"), "---\nname: codex-skill\ndescription: Use when codex things\n---\nbody\n");
  const r = build(f, { CLAUDE_PLUGIN_ROOT: pluginRoot });
  assert.equal(r.built, true);
  const j = idx(f);
  assert.equal(j.format, INDEX_FORMAT);
  assert.deepEqual(j.skills.map((s) => [s.name, s.scope]).sort(), [["codex-skill", "codex"], ["plug-skill", "plugin"], ["proj-skill", "project"], ["user-skill", "user"]]);
  assert.equal(j.skills.find((s) => s.name === "user-skill").ver, "4");
  assert.ok(j.skills.find((s) => s.name === "plug-skill").tokens.includes("plugin"));
  assert.ok(j.skills.find((s) => s.name === "plug-skill").tokens.includes("trigger"), "when_to_use words count");
  assert.doesNotMatch(JSON.stringify(j), /SECRET BODY/);
  assert.ok(indexAgeMinutes(j) <= 1);
});

test("invalidation: unchanged is not rebuilt; an added skill, an edited file and a removed skill each rebuild", async () => {
  const f = fresh();
  f.skill("one", "Use when one thing");
  assert.equal(build(f).built, true);
  assert.equal(build(f).built, false, "same signature");
  const two = f.skill("two", "Use when two things");
  assert.equal(build(f).built, true, "added");
  assert.equal(idx(f).skills.length, 2);
  assert.equal(build(f).built, false);
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(two, later, later);
  assert.equal(build(f).built, true, "edited (mtime)");
  fs.rmSync(path.dirname(two), { recursive: true });
  assert.equal(build(f).built, true, "removed");
  assert.deepEqual(idx(f).skills.map((s) => s.name), ["one"]);
});

test("only the session-start tail builds it: the prompt hook reads, and a missing index stays missing", async () => {
  const f = fresh();
  f.skill("alpha", "Use when alpha things happen in the alpha module today");
  const input = payloads.prompt(f, "i1", "alpha things happen in the alpha module today");
  await promptObserver.match(input.prompt, "claude", { typed: true }, { input, env: f.env, plugin: true });
  assert.equal(idx(f), null, "the prompt hook did not build it");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.equal(idx(f).skills.length, 1);
});

test("a skill added mid-session is not seen until the next session start", async () => {
  const f = fresh();
  f.skill("alpha", "Use when alpha things happen in the alpha module today");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  f.skill("late", "Use when the late arrival gadget breaks down badly");
  assert.deepEqual(idx(f).skills.map((s) => s.name), ["alpha"]);
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.deepEqual(idx(f).skills.map((s) => s.name).sort(), ["alpha", "late"]);
});

test("a bad index reads as absent: wrong format, not JSON, oversize, a link", { skip: process.platform === "win32" }, () => {
  const f = fresh();
  f.skill("one", "Use when one thing");
  build(f);
  const file = path.join(f.root, "state", "packs", "skill-index", `${f.projectKey}.json`);
  const good = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(good), format: 99 }));
  assert.equal(idx(f), null);
  fs.writeFileSync(file, "not json");
  assert.equal(idx(f), null);
  fs.writeFileSync(file, `{"format":1,"skills":[${'"x",'.repeat(400_000)}"y"]}`);
  assert.equal(idx(f), null);
  fs.rmSync(file);
  const target = path.join(f.tmp, "elsewhere.json");
  fs.writeFileSync(target, good);
  fs.symlinkSync(target, file);
  assert.equal(idx(f), null);
});

test("a folder that is not there, a file that is not a skill and a dot folder are skipped; two names for one folder count once", () => {
  const f = fresh();
  f.skill("real", "Use when real things");
  fs.mkdirSync(path.join(f.home, ".claude", "skills", "empty-folder"), { recursive: true });
  fs.mkdirSync(path.join(f.home, ".claude", "skills", ".hidden"), { recursive: true });
  fs.writeFileSync(path.join(f.home, ".claude", "skills", ".hidden", "SKILL.md"), "---\nname: hidden\ndescription: x\n---\n");
  fs.writeFileSync(path.join(f.home, ".claude", "skills", "README.md"), "x");
  build(f);
  assert.deepEqual(idx(f).skills.map((s) => s.name), ["real"]);
  const roots = skillRoots({ cwd: f.project, env: { ...f.env, CLAUDE_PLUGIN_ROOT: path.join(f.home, ".claude") } });
  assert.equal(roots.filter((r) => r.dir === path.join(f.home, ".claude", "skills")).length, 1);
});
