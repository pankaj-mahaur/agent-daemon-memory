// packs-2 E4: a skill-retire proposal is accepted only when a vote rule says the skill has earned it, whatever the model thinks of the skill:
//   votes      5 or more fires in 90 days with a net negative vote (a fire followed by a correction is -1)
//   unused     no fire in 90 days, by a usage log that has run that long, and a skill file that old
//   code-gone  a project skill that names repository paths in backticks, none of which exists any more
// The proposal is still only a pending record: the user applies it, and the skill goes to an archive, never deleted.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { runBeforeApply } from "../src/wrapup/apply.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { appendUsage, sha12 } from "../src/packs/evolve/log.mjs";
import { RETIRE_DAYS, RETIRE_MIN_FIRES, namedPaths, retireVerdict } from "../src/packs/evolve/retire.mjs";

const world = makeWorld({ prefix: "ad-retire-" });
after(() => world.cleanup());
const P = world.project;
const DAY = 86_400_000;
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const now = Date.now();
const retire = (target) => ({ kind: "skill-retire", title: `retire ${target}`, why: "it is not useful", confidence: 0.7, evidence: ev, target });

const skillDir = (name, scope) => (scope === "project" ? path.join(P, ".claude", "skills", name) : path.join(world.claudeDir, "skills", name));
function writeSkill(name, { scope = "user", body = "Steps.\n", ageDays = 0 } = {}) {
  const dir = skillDir(name, scope);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SKILL.md");
  fs.writeFileSync(file, `---\nname: ${name}\ndescription: Use when doing ${name} work in this project\n---\n${body}`);
  if (ageDays) {
    const t = new Date(now - ageDays * DAY);
    fs.utimesSync(file, t, t);
  }
  return file;
}
let seq = 0;
/** One logged event, `daysAgo` days back. */
function log(skill, k, daysAgo, { session, n = 1 } = {}) {
  const t = Math.floor((now - daysAgo * DAY) / 1000);
  const projectKey = packProjectKey(P, { create: true });
  appendUsage({ root: adRoot(), projectKey, mode: "on", now: now - daysAgo * DAY, rec: { k, t, skill, session: session ?? sha12(`s${++seq}`), turn: "abcdef01", n, src: "tool", h: sha12(`p${seq}`) } });
}
/** `fires` fires of a skill with `corrected` of them followed by a correction in the next turn. */
function fires(skill, count, corrected, daysAgo = 5) {
  for (let i = 0; i < count; i++) {
    const session = sha12(`${skill}-${i}-${++seq}`);
    log(skill, "fire", daysAgo, { session, n: 1 });
    if (i < corrected) log(skill, "corr", daysAgo, { session, n: 2 });
  }
}

beforeEach(async () => {
  await world.reset();
  fs.rmSync(path.join(adRoot(), "memory", "skill-usage"), { recursive: true, force: true });
});

test("the rules, as numbers: 5 fires, 90 days", () => {
  assert.equal(RETIRE_MIN_FIRES, 5);
  assert.equal(RETIRE_DAYS, 90);
});

test("votes: 5 or more fires in 90 days with a net negative vote earns a retire", async () => {
  writeSkill("noisy");
  fires("noisy", 5, 5);
  const v = retireVerdict({ cwd: P, name: "noisy", scope: "user", file: skillDir("noisy") + "/SKILL.md", now });
  assert.deepEqual([v.ok, v.rule], [true, "votes"]);
  assert.match(v.detail, /5 fires in 90 days, net vote -5/);
  const r = await submitVia(world, [retire("noisy")]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(r.records[0].kind, "skill-retire");
  assert.equal(r.records[0].status, "pending", "nothing is applied: it waits for the user's review");
});

test("votes: not enough fires, not net negative, or the fires are too old, and it is refused with the rules in the reason", async () => {
  writeSkill("few");
  fires("few", 4, 4);
  writeSkill("fine");
  fires("fine", 6, 0);
  writeSkill("stale");
  fires("stale", 6, 6, 120);
  for (const name of ["few", "fine", "stale"]) {
    const v = retireVerdict({ cwd: P, name, scope: "user", file: skillDir(name) + "/SKILL.md", now });
    assert.equal(v.ok, false, name);
  }
  const r = await submitVia(world, ["few", "fine"].map(retire));
  assert.equal(r.records.length, 0);
  assert.match(r.line, /no retire rule applies to few: it takes 5 or more fires with a net negative vote in 90 days, no fires in 90 days, or the code it covers gone/);
});

test("votes: a net of zero is not negative (fires with no correction and no verify run vote nothing); the net is what counts, not the share corrected", () => {
  writeSkill("even");
  fires("even", 6, 0);
  assert.equal(retireVerdict({ cwd: P, name: "even", scope: "user", file: skillDir("even") + "/SKILL.md", now }).ok, false);
  writeSkill("half-corrected");
  fires("half-corrected", 6, 3);
  const v = retireVerdict({ cwd: P, name: "half-corrected", scope: "user", file: skillDir("half-corrected") + "/SKILL.md", now });
  assert.deepEqual([v.ok, v.rule], [true, "votes"]);
  assert.match(v.detail, /net vote -3/);
});

test("unused: no fire in 90 days, a log that has run that long, a skill that old", async () => {
  writeSkill("dusty", { ageDays: 200 });
  log("other-skill", "fire", 150);
  log("other-skill", "fire", 3);
  const v = retireVerdict({ cwd: P, name: "dusty", scope: "user", file: skillDir("dusty") + "/SKILL.md", now });
  assert.deepEqual([v.ok, v.rule], [true, "unused"]);
  const r = await submitVia(world, [retire("dusty")]);
  assert.equal(r.records.length, 1, r.line);
});

test("unused is refused without the evidence: a young skill, a young or silent log, or a recent fire", () => {
  const check = (name) => retireVerdict({ cwd: P, name, scope: "user", file: skillDir(name) + "/SKILL.md", now });
  writeSkill("young", { ageDays: 10 });
  log("other-skill", "fire", 150);
  log("other-skill", "fire", 3);
  assert.equal(check("young").ok, false, "the file is younger than 90 days");
  writeSkill("no-history", { ageDays: 200 });
  fs.rmSync(path.join(adRoot(), "memory", "skill-usage"), { recursive: true, force: true });
  log("other-skill", "fire", 20);
  assert.equal(check("no-history").ok, false, "the log is younger than 90 days: absence of fires proves nothing");
  fs.rmSync(path.join(adRoot(), "memory", "skill-usage"), { recursive: true, force: true });
  writeSkill("quiet-log", { ageDays: 200 });
  log("other-skill", "fire", 150);
  assert.equal(check("quiet-log").ok, false, "the log has gone quiet (nothing in 90 days): it may be off");
  log("other-skill", "fire", 3);
  writeSkill("recent", { ageDays: 200 });
  log("recent", "fire", 30);
  assert.equal(check("recent").ok, false, "it fired 30 days ago");
  assert.equal(check("quiet-log").ok, true, "and with the log alive, the one that never fired is unused");
});

test("code-gone: a project skill whose repository paths no longer exist", async () => {
  writeSkill("legacy-parser", { scope: "project", body: "Edit `src/old-parser.js` and `lib/legacy/` carefully.\n" });
  const v = retireVerdict({ cwd: P, name: "legacy-parser", scope: "project", file: skillDir("legacy-parser", "project") + "/SKILL.md", now });
  assert.deepEqual([v.ok, v.rule], [true, "code-gone"]);
  assert.match(v.detail, /none of the 2 repository paths it names exists now/);
  const r = await submitVia(world, [retire("legacy-parser")]);
  assert.equal(r.records.length, 1, r.line);
});

test("code-gone is not true while any named path exists, for a user skill, or for a skill that names none", () => {
  const verdict = (name, scope) => retireVerdict({ cwd: P, name, scope, file: skillDir(name, scope) + "/SKILL.md", now });
  writeSkill("half", { scope: "project", body: "See `src/parser.js` and `src/removed.js`.\n" });
  assert.equal(verdict("half", "project").ok, false, "src/parser.js is still there");
  writeSkill("user-level", { scope: "user", body: "Edit `src/removed.js`.\n" });
  assert.equal(verdict("user-level", "user").ok, false, "a user skill covers no one repository");
  writeSkill("no-paths", { scope: "project", body: "Be careful and kind.\n" });
  assert.equal(verdict("no-paths", "project").ok, false);
  writeSkill("outside", { scope: "project", body: "See `../../etc/passwd.md` and `/etc/hosts`.\n" });
  assert.equal(verdict("outside", "project").ok, false, "paths that leave the repository are not repository paths");
});

test("namedPaths keeps relative repository paths in backticks and nothing else", () => {
  const text = "Edit `src/a.js`, `docs/`, `README.md`, `package.json`; not `npm test`, `https://x.test/a.js`, `/abs/a.js`, `~/a.js`, `../a.js`, `a b/c.js`, `foo`, `*.js`, `src/**`.";
  assert.deepEqual(namedPaths(text), ["src/a.js", "docs/", "README.md", "package.json"]);
  assert.equal(namedPaths("x ".repeat(100) + Array.from({ length: 60 }, (_, i) => `\`src/f${i}.js\``).join(" ")).length, 40, "capped");
});

test("a retire for a skill that is not there, or a link, or this product's own, is still dropped by the kind's own checks", async () => {
  const r = await submitVia(world, [retire("no-such-skill")]);
  assert.equal(r.records.length, 0);
  assert.match(r.line, /no skill named no-such-skill/);
});

test("the pack's rule is the evolve pack's: a retire reaches the rule only through the skill-retire augment, and nothing in it applies anything", () => {
  const src = fs.readFileSync(new URL("../src/packs/evolve/retire.mjs", import.meta.url), "utf8");
  assert.match(src, /augment: Object\.freeze\(\["skill-retire"\]\)/);
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ""), /rmSync|renameSync|unlinkSync|writeFileSync|applyProposal/);
});

const applyCtx = (p) => ({ cwd: P, id: p.id, p, scope: p.scope, env: process.env, now });

test("the rules are checked again at apply: a skill that fired since, or a path that came back, no longer qualifies", async () => {
  writeSkill("revived", { scope: "project", body: "Edit `src/old-parser.js` carefully.\n" });
  const r = await submitVia(world, [retire("revived")]);
  assert.equal(r.records.length, 1, r.line);
  const rec = r.records[0];
  assert.equal(await runBeforeApply(applyCtx(rec)), null, "still earned");
  fs.writeFileSync(path.join(P, "src", "old-parser.js"), "export {};\n");
  const back = await runBeforeApply(applyCtx(rec));
  assert.equal(back?.ok, false);
  assert.match(back.why, /no retire rule applies to revived/);
  fs.rmSync(path.join(P, "src", "old-parser.js"));
  assert.equal(await runBeforeApply(applyCtx(rec)), null, "gone again");
});

test("apply: a votes retire stops qualifying when the net vote is no longer negative; a kind other than retire is not judged", async () => {
  writeSkill("noisy");
  fires("noisy", 5, 5);
  const r = await submitVia(world, [retire("noisy")]);
  assert.equal(r.records.length, 1, r.line);
  assert.equal(await runBeforeApply(applyCtx(r.records[0])), null);
  fs.rmSync(path.join(adRoot(), "memory", "skill-usage"), { recursive: true, force: true });
  assert.equal((await runBeforeApply(applyCtx(r.records[0])))?.ok, false, "the log it rested on is gone");
  assert.equal(await runBeforeApply({ ...applyCtx(r.records[0]), p: { kind: "doc-update", target: "README.md", edits: [], append: "x" } }), null);
});

const ownRoot = adRoot() === world.root;
const SEALED = { skip: !ownRoot && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };

test("with the packs off a retire is refused at submit and at apply: no usage log can be trusted, so no rule holds", SEALED, async (t) => {
  writeSkill("noisy");
  fires("noisy", 5, 5);
  const r = await submitVia(world, [retire("noisy")]);
  assert.equal(r.records.length, 1, r.line);
  writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(world.root, ...rel), { force: true }); });
  const at = await runBeforeApply(applyCtx(r.records[0]));
  assert.equal(at?.ok, false);
  assert.match(at.why, /the packs are off, so the retire rules cannot be checked/);
});
