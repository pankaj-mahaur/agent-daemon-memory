// packs-2 E2: a trigger eval set is SYNTHETIC by default. Should-fire cases are phrases of the skill's own description, should-not-fire cases are
// phrases of other skills' descriptions; the set holds at most 30 cases, split 60/40 train/test, every case starts consistent (a should-fire case
// fires the skill, a should-not-fire case does not), and `packs skills seed` writes it as a sealed record in the ad root, never in the repo.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, walk } from "../testkit/skill-log-fixtures.mjs";
import { skillMetas } from "../src/packs/skill-index.mjs";
import { MAX_CASES, casesOf, phrasesOf, readSet, seedCases, splitOf } from "../src/packs/evolve/evalset.mjs";
import { fires } from "../src/packs/evolve/regress.mjs";
import { skillsMain } from "../src/packs/evolve/cli.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture({ prefix: "ad-evalset-" });
  fixtures.push(f);
  return f;
};
after(() =>
  fixtures.forEach((f) => {
    fs.rmSync(path.join(f.root, "memory", "skill-evals", f.projectKey), { recursive: true, force: true });
    f.cleanup();
  })
);

const RELEASE = "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing. Check the release notes before publishing the package";
const DOCS = "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint";
const DEPLOY = "Use when deploying the application to production servers. Run the smoke tests after the rollout finishes";

function world() {
  const f = fresh();
  f.skill("release", RELEASE);
  f.skill("docs", DOCS);
  f.skill("deploy", DEPLOY);
  const metas = skillMetas({ cwd: f.project, env: f.env });
  const me = metas.find((m) => m.name === "release");
  return { f, metas, me, others: metas.filter((m) => m !== me) };
}

test("the split is 60/40 by position and every set stays under 30 cases", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(splitOf), ["train", "train", "train", "test", "test", "train", "train", "train", "test", "test"]);
  const f = fresh();
  f.skill("main-skill", "Use when handling the quarterly invoice export. Export every invoice to a spreadsheet file. Check the totals before sending the report. Archive the old exports after each quarter ends. Remind the team about the deadline each month");
  for (let i = 0; i < 40; i++) f.skill(`other-${String(i).padStart(2, "0")}`, `Use when topic${i} number${i} appears. Handle widget${i} carefully with gadget${i} tools. Always verify thing${i} before sending doodad${i} onward`);
  const metas = skillMetas({ cwd: f.project, env: f.env });
  const me = metas.find((m) => m.name === "main-skill");
  const s = seedCases({ meta: me, others: metas.filter((m) => m !== me) });
  assert.ok(s.cases.length <= MAX_CASES && s.cases.length >= 10, `${s.cases.length} cases`);
  const train = s.cases.filter((c) => c.split === "train").length;
  assert.equal(train, s.cases.filter((_, i) => splitOf(i) === "train").length);
  assert.ok(Math.abs(train / s.cases.length - 0.6) <= 0.1, `${train} of ${s.cases.length} are train`);
  for (const split of ["train", "test"]) for (const expect of ["fire", "skip"]) assert.ok(s.cases.some((c) => c.split === split && c.expect === expect), `${split} holds ${expect} cases`);
  assert.equal(new Set(s.cases.map((c) => c.id)).size, s.cases.length, "ids are unique");
});

test("synthetic cases: should-fire from the skill's own description, should-not-fire from other skills'; every one starts consistent", () => {
  const { me, others } = world();
  const s = seedCases({ meta: me, others });
  assert.equal(s.source, "synthetic");
  assert.ok(s.cases.every((c) => c.src === "synthetic"), "no real prompt text anywhere");
  const own = `${RELEASE}`.toLowerCase();
  const theirs = [DOCS, DEPLOY].join(" ").toLowerCase();
  const fire = s.cases.filter((c) => c.expect === "fire");
  const skip = s.cases.filter((c) => c.expect === "skip");
  assert.ok(fire.length >= 2 && skip.length >= 2, `${fire.length} fire, ${skip.length} skip`);
  for (const c of fire) assert.ok(own.includes(c.text.toLowerCase().replace(/[,]/g, "")) || own.includes(c.text.toLowerCase()), `fire case from the description: ${c.text}`);
  for (const c of skip) assert.ok(theirs.includes(c.text.toLowerCase()), `skip case from another skill: ${c.text}`);
  for (const c of fire) assert.equal(fires(c.text, me.tokens), true, c.text);
  for (const c of skip) assert.equal(fires(c.text, me.tokens), false, c.text);
});

test("phrasesOf keeps only phrases with enough words, at most 160 characters, unique", () => {
  const ph = phrasesOf({ description: "Use when releasing. Ship it now. Bump the version number and tag the commit. Bump the version number and tag the commit.", whenToUse: `"cut a new release now"`, triggers: ["cut a new release now", "go"] });
  assert.ok(ph.includes("Bump the version number and tag the commit"));
  assert.ok(!ph.includes("Ship it now") && !ph.includes("go"), "too short to score");
  assert.equal(new Set(ph.map((p) => p.toLowerCase())).size, ph.length);
  assert.ok(phrasesOf({ description: `${"word ".repeat(80)}end` }).every((p) => p.length <= 160));
});

test("a skill with no usable text makes no cases, and a skill alone makes no should-not-fire cases", () => {
  const f = fresh();
  f.skill("tiny", "Hi");
  const metas = skillMetas({ cwd: f.project, env: f.env });
  assert.deepEqual(seedCases({ meta: metas.find((m) => m.name === "tiny"), others: [] }).cases, []);
  const g = fresh();
  g.skill("solo", RELEASE);
  const gm = skillMetas({ cwd: g.project, env: g.env });
  const s = seedCases({ meta: gm.find((m) => m.name === "solo"), others: [] });
  assert.ok(s.cases.length > 0 && s.cases.every((c) => c.expect === "fire"));
});

test("casesOf reads a record as data: bad ids, texts, expectations and splits are dropped, and more than 30 are cut", () => {
  const ok = { id: "0123abcd", text: "bump the version number", expect: "fire", src: "synthetic", split: "train" };
  const rec = { cases: [ok, { ...ok, id: "nothex" }, { ...ok, id: "11111111", text: "" }, { ...ok, id: "22222222", expect: "maybe" }, { ...ok, id: "33333333", split: "valid" }, { ...ok }, null, "x"] };
  assert.deepEqual(casesOf(rec), [ok]);
  const many = { cases: Array.from({ length: 50 }, (_, i) => ({ ...ok, id: i.toString(16).padStart(8, "0") })) };
  assert.equal(casesOf(many).length, MAX_CASES);
  assert.deepEqual(casesOf(null), []);
});

test("packs skills seed writes a sealed record in the ad root, never in the project; eval scores it; a second seed needs --replace", async () => {
  const { f, me } = world();
  const out = [];
  const err = [];
  const io = { out: (t) => out.push(t), err: (t) => err.push(t), env: f.env, cwd: f.project };
  const before = walk(f.project);
  assert.equal(await skillsMain(["seed", "release"], io), 0, err.join("\n"));
  assert.match(out.join("\n"), /release: \d+ cases/);
  assert.match(out.join("\n"), /Synthetic only/);
  const rec = readSet({ root: f.root, projectKey: f.projectKey, skill: "release" });
  assert.ok(rec && rec.format === 1 && rec.cases.length >= 4, "a record was read back through the seal");
  const file = path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json");
  assert.ok(fs.existsSync(file));
  assert.deepEqual(walk(f.project), before, "nothing was written in the project");
  assert.ok(!walk(f.project).some((p) => p.includes("skill-evals")));
  // eval: read-only, scores the stored set
  out.length = 0;
  assert.equal(await skillsMain(["eval", "release"], io), 0);
  assert.match(out.join("\n"), /release: train \d+\/\d+, test \d+\/\d+ \(stored set, synthetic, \d+ cases\)/);
  out.length = 0;
  assert.equal(await skillsMain(["eval"], io), 0);
  assert.match(out.join("\n"), /^release: train/m);
  // seeding again is refused without --replace
  err.length = 0;
  assert.equal(await skillsMain(["seed", "release"], io), 1);
  assert.match(err.join("\n"), /already has a set.*--replace/);
  assert.equal(await skillsMain(["seed", "release", "--replace"], io), 0);
  assert.ok(me, "fixture");
});

test("packs skills seed and eval refuse what they cannot do, in plain words", async () => {
  const { f } = world();
  const err = [];
  const io = { out: () => {}, err: (t) => err.push(t), env: f.env, cwd: f.project };
  assert.equal(await skillsMain(["seed"], io), 2);
  assert.equal(await skillsMain(["seed", "no-such-skill"], io), 1);
  assert.match(err.join("\n"), /no skill named no-such-skill/);
  assert.equal(await skillsMain(["seed", "../../etc"], io), 1);
  assert.equal(await skillsMain(["seed", "release", "--bogus"], io), 2);
  assert.equal(await skillsMain(["eval", "a", "b"], io), 2);
  assert.equal(await skillsMain(["nope"], io), 2);
  assert.match(err.join("\n"), /usage: packs skills stats .*seed <skill>.*eval/);
  // eval with no stored set says how to make one
  const out = [];
  assert.equal(await skillsMain(["eval"], { ...io, out: (t) => out.push(t) }), 0);
  assert.match(out.join("\n"), /No eval sets yet/);
});

test("eval on a skill with no stored set scores a synthetic one built now, and says so", async () => {
  const { f } = world();
  const out = [];
  assert.equal(await skillsMain(["eval", "release"], { out: (t) => out.push(t), err: () => {}, env: f.env, cwd: f.project }), 0);
  assert.match(out.join("\n"), /synthetic, built now: no stored set/);
  assert.ok(!fs.existsSync(path.join(f.root, "memory", "skill-evals", f.projectKey)), "reading wrote nothing");
});
