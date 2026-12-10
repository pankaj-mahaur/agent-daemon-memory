// The skill listing a host puts in the model's context (plan v16.2): only the skills the model may
// invoke are listed, and the whole plugin stays inside a fixed character budget. The verification
// pack is one model-invocable router (verify-change); its five technique skills are
// `disable-model-invocation: true` and are read through the router. Static: it reads the built
// plugin's SKILL.md frontmatter, nothing runs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { build, NAME, VERIFY_PACK_SKILLS } = await import("../scripts/build-host-packages.mjs");
const { COMMANDS } = await import("../src/memory-install/command-skills.mjs");
const { packSkills, packRouters } = await import("../src/packs/skills.mjs");
const { ROUTER, VERIFY_PACK_SKILLS: INSTALL_PACK } = await import("../src/memory-install/verify-pack.mjs");

/** The character budget for name + description + when_to_use over every model-invocable skill. */
const LISTING_BUDGET = 5000;
/** The most one new pack router may take of the listing (plugin-packs-2 plan, section 8). */
const PACK_ROUTER_BUDGET = 700;
/** The most typed commands the plugin ships (docs/verification.md says why not more). */
const MAX_TYPED_COMMANDS = 15;

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-listing-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
build({ out: path.join(TMP, "out"), targets: ["claude-code"] });

const SKILLS = path.join(TMP, "out");
const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)]));
const skills = find(SKILLS)
  .filter((f) => /[\\/]skills[\\/][^\\/]+[\\/]SKILL\.md$/.test(f))
  .map((f) => {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(f, "utf8"))[1];
    const get = (k) => new RegExp(`^${k}:\\s*(.*)$`, "m").exec(fm)?.[1] ?? "";
    return { file: f, dir: path.basename(path.dirname(f)), name: get("name"), size: get("name").length + get("description").length + get("when_to_use").length, typed: /^disable-model-invocation: true$/m.test(fm) };
  });
const listed = skills.filter((s) => !s.typed);

test("the verification router is named verify-change and the pack lists it first", () => {
  assert.equal(ROUTER, "verify-change");
  assert.deepEqual(VERIFY_PACK_SKILLS, INSTALL_PACK, "the plugin build and the setup route name the same pack");
  assert.equal(VERIFY_PACK_SKILLS[0], ROUTER);
  assert.ok(!VERIFY_PACK_SKILLS.includes("verify"), "the old router name is gone");
});

test("only the memory skill, the verify router, next and the plan router are model-invocable; the technique and the plan's typed skills are not", () => {
  assert.deepEqual(packRouters(), ["plan-change"]);
  assert.deepEqual(listed.map((s) => s.dir).sort(), [NAME, ROUTER, "next", ...packRouters()].sort());
  for (const t of packSkills().filter((s) => !s.router)) assert.ok(skills.find((x) => x.dir === t.name)?.typed, `${t.name}: disable-model-invocation: true`);
  for (const t of VERIFY_PACK_SKILLS.filter((s) => s !== ROUTER)) {
    const s = skills.find((x) => x.dir === t);
    assert.ok(s?.typed, `${t}: disable-model-invocation: true (reached through the router)`);
  }
  for (const s of skills) assert.equal(s.name, s.dir, `${s.dir}: name matches its folder`);
});

test(`the model-invocable skill listing stays within ${LISTING_BUDGET} characters`, () => {
  const total = listed.reduce((n, s) => n + s.size, 0);
  assert.ok(total <= LISTING_BUDGET, `the listing is ${total} characters (budget ${LISTING_BUDGET}): ${listed.map((s) => `${s.dir} ${s.size}`).join(", ")}`);
  for (const s of listed) assert.ok(s.size <= 1536, `${s.dir}: one entry over Claude Code's 1,536-character cap`);
});

test(`each pack router takes at most ${PACK_ROUTER_BUDGET} characters of the listing`, () => {
  for (const name of packRouters()) {
    const s = skills.find((x) => x.dir === name);
    assert.ok(s, `${name} ships`);
    assert.ok(s.size <= PACK_ROUTER_BUDGET, `${name}: ${s.size} characters (budget ${PACK_ROUTER_BUDGET})`);
  }
});

test(`the plugin ships at most ${MAX_TYPED_COMMANDS} typed commands, all explicit-only`, () => {
  // (the flows plugin has a skill of its own named plan: this plugin's commands only)
  const commands = skills.filter((s) => COMMANDS.includes(s.dir) && s.file.split(path.sep).join("/").includes(`/plugins/${NAME}/skills/`));
  assert.equal(commands.length, COMMANDS.length, "every command is a skill folder in the plugin");
  assert.ok(commands.every((s) => s.typed), "a typed command is never model-invocable");
  assert.ok(commands.length <= MAX_TYPED_COMMANDS, `${commands.length} typed commands (max ${MAX_TYPED_COMMANDS}): ${commands.map((s) => s.dir).join(", ")}`);
});
