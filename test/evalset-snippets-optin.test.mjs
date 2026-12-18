// packs-2 E2 / D3: real prompts seed an eval case ONLY with `evolve.log=snippets` (the one opt-in that ever stored prompt text). Without it the log
// holds no text, a seed never reads any, and a snippet case already in a set is ignored the moment the opt-in is gone. A snippet is scrubbed
// first; one that held a secret, an e-mail address or a phone number is not kept as a case.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture } from "../testkit/skill-log-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { skillMetas } from "../src/packs/skill-index.mjs";
import { appendUsage, sha12 } from "../src/packs/evolve/log.mjs";
import { casesOf, effectiveSet, readSet, seedCases, writeSet } from "../src/packs/evolve/evalset.mjs";
import { skillsMain } from "../src/packs/evolve/cli.mjs";
import { purgeSnippetCases } from "../src/packs/evolve/evalpurge.mjs";
import { refreshTail } from "../src/packs/evolve/hooks.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture({ prefix: "ad-evalsnip-" });
  fixtures.push(f);
  f.skill("release", "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing");
  f.skill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
  return f;
};
after(() =>
  fixtures.forEach((f) => {
    fs.rmSync(path.join(f.root, "memory", "skill-evals", f.projectKey), { recursive: true, force: true });
    f.cleanup();
  })
);

const ownRoot = () => {
  const f = skillFixture();
  const ok = f.root === f.env.AD_ROOT;
  f.cleanup();
  return ok;
};
const SEALED = { skip: !ownRoot() && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };

const fire = (f, skill, x, t) => appendUsage({ root: f.root, projectKey: f.projectKey, mode: "snippets", now: t * 1000, rec: { k: "fire", t, skill, session: sha12("s"), turn: "abcdef01", n: 1, src: "tool", h: sha12(x), x } });
const SNIP_OWN = "please bump the version number and tag the release commit";
const SNIP_OTHER = "write the documentation pages for the public API reference";
const metasOf = (f) => {
  const metas = skillMetas({ cwd: f.project, env: f.env });
  const me = metas.find((m) => m.name === "release");
  return { me, others: metas.filter((m) => m !== me) };
};

test("with the opt-in, snippets of the usage log become cases (own fire as should-fire, another skill's as should-not-fire)", () => {
  const f = fresh();
  fire(f, "release", SNIP_OWN, 1_800_000_000);
  fire(f, "docs", SNIP_OTHER, 1_800_000_001);
  const { me, others } = metasOf(f);
  const s = seedCases({ meta: me, others, snippets: true, root: f.root, projectKey: f.projectKey });
  assert.equal(s.source, "synthetic+snippets");
  const snip = s.cases.filter((c) => c.src === "snippet");
  assert.deepEqual(snip.map((c) => [c.text, c.expect]).sort(), [[SNIP_OTHER, "skip"], [SNIP_OWN, "fire"]].sort());
  assert.ok(s.cases.some((c) => c.src === "synthetic"), "synthetic cases still fill the set");
});

test("without the opt-in a seed reads no prompt text, even from a log an earlier opt-in left behind", () => {
  const f = fresh();
  fire(f, "release", SNIP_OWN, 1_800_000_000);
  const { me, others } = metasOf(f);
  const s = seedCases({ meta: me, others, snippets: false, root: f.root, projectKey: f.projectKey });
  assert.equal(s.source, "synthetic");
  assert.ok(s.cases.every((c) => c.src === "synthetic"));
  assert.ok(!s.cases.some((c) => c.text === SNIP_OWN), "the typed prompt is not a case");
});

test("the CLI seed in the default mode ignores the log's text and says it was synthetic only", async () => {
  const f = fresh();
  fire(f, "release", SNIP_OWN, 1_800_000_000);
  const out = [];
  assert.equal(await skillsMain(["seed", "release"], { out: (t) => out.push(t), err: (t) => out.push(`ERR ${t}`), env: f.env, cwd: f.project }), 0, out.join("\n"));
  assert.match(out.join("\n"), /Synthetic only: built from skill descriptions, no prompt text was read/);
  const rec = readSet({ root: f.root, projectKey: f.projectKey, skill: "release" });
  assert.ok(rec.cases.every((c) => c.src === "synthetic"), "the stored set holds no typed text");
  assert.ok(!JSON.stringify(rec).includes(SNIP_OWN));
});

test("a snippet that holds a secret, an e-mail address or a phone number is not kept as a case", () => {
  const f = fresh();
  fire(f, "release", "bump the version number mail jane.doe@example.com now", 1_800_000_000);
  fire(f, "release", "bump version tag ghp_abcdefghijklmnopqrstuvwxyz0123456789", 1_800_000_001);
  fire(f, "release", "bump the version number call +44 7700 900123 now", 1_800_000_002);
  const { me, others } = metasOf(f);
  const s = seedCases({ meta: me, others, snippets: true, root: f.root, projectKey: f.projectKey });
  assert.deepEqual(s.cases.filter((c) => c.src === "snippet"), []);
  assert.ok(!/example\.com|ghp_|7700/.test(JSON.stringify(s)));
});

test("a snippet case stored in a set is ignored unless the opt-in stands, and the gate's effective set follows the mode", () => {
  const f = fresh();
  const { me, others } = metasOf(f);
  const cases = [
    { id: "aaaaaaa1", text: SNIP_OWN, expect: "fire", src: "snippet", split: "train" },
    { id: "aaaaaaa2", text: "bump the version number for the release", expect: "fire", src: "synthetic", split: "train" },
  ];
  writeSet({ root: f.root, projectKey: f.projectKey, skill: "release", cases, source: "synthetic+snippets" });
  const rec = readSet({ root: f.root, projectKey: f.projectKey, skill: "release" });
  assert.equal(casesOf(rec, { mode: "on" }).length, 1);
  assert.equal(casesOf(rec, { mode: "off" }).length, 1);
  assert.equal(casesOf(rec, { mode: "snippets" }).length, 2);
  assert.deepEqual(effectiveSet({ root: f.root, projectKey: f.projectKey, meta: me, others, mode: "on" }).cases.map((c) => c.id), ["aaaaaaa2"]);
  assert.deepEqual(effectiveSet({ root: f.root, projectKey: f.projectKey, meta: me, others, mode: "snippets" }).cases.map((c) => c.id), ["aaaaaaa1", "aaaaaaa2"]);
});

test("with the sealed snippets setting the CLI seed uses the log's snippets and says so", SEALED, async (t) => {
  const f = fresh();
  writeSealedPackSettings(f.root, { "evolve.log": "snippets" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(f.root, ...rel), { force: true }); });
  fire(f, "release", SNIP_OWN, 1_800_000_000);
  const out = [];
  assert.equal(await skillsMain(["seed", "release"], { out: (x) => out.push(x), err: (x) => out.push(`ERR ${x}`), env: f.env, cwd: f.project }), 0, out.join("\n"));
  assert.match(out.join("\n"), /Real prompt snippets from the usage log were used/);
  assert.ok(readSet({ root: f.root, projectKey: f.projectKey, skill: "release" }).cases.some((c) => c.src === "snippet"));
});

test("snippet cases leave the disk when the opt-in is gone: the CLI's seed and eval, and the session-start tail, rewrite the set without them", async () => {
  const f = fresh();
  const cases = [
    { id: "aaaaaaa1", text: SNIP_OWN, expect: "fire", src: "snippet", split: "train" },
    { id: "aaaaaaa2", text: "bump the version number for the release", expect: "fire", src: "synthetic", split: "train" },
  ];
  const write = () => writeSet({ root: f.root, projectKey: f.projectKey, skill: "release", cases, source: "synthetic+snippets" });
  const stored = () => readSet({ root: f.root, projectKey: f.projectKey, skill: "release" })?.cases.map((c) => c.id);
  // the pure function
  write();
  assert.deepEqual(stored(), ["aaaaaaa1", "aaaaaaa2"]);
  assert.equal(purgeSnippetCases({ root: f.root, projectKey: f.projectKey }), 1);
  assert.deepEqual(stored(), ["aaaaaaa2"]);
  assert.equal(purgeSnippetCases({ root: f.root, projectKey: f.projectKey }), 0, "nothing left to remove");
  assert.ok(!fs.readFileSync(path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json"), "utf8").includes("tag the release commit"));
  const io = (out = []) => ({ out: (t) => out.push(t), err: (t) => out.push(`ERR ${t}`), env: f.env, cwd: f.project });
  // eval (default mode)
  write();
  assert.equal(await skillsMain(["eval", "release"], io()), 0);
  assert.deepEqual(stored(), ["aaaaaaa2"], "eval took them out");
  // seed --replace (default mode) never carries them back
  write();
  assert.equal(await skillsMain(["seed", "release", "--replace"], io()), 0);
  assert.ok(readSet({ root: f.root, projectKey: f.projectKey, skill: "release" }).cases.every((c) => c.src === "synthetic"));
  // the session-start tail
  write();
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.deepEqual(stored(), ["aaaaaaa2"], "the session-start tail took them out");
});

test("a set with no snippet case is not rewritten, and the purge needs a project", () => {
  const f = fresh();
  writeSet({ root: f.root, projectKey: f.projectKey, skill: "release", cases: [{ id: "aaaaaaa2", text: "bump the version number for the release", expect: "fire", src: "synthetic", split: "train" }], source: "synthetic" });
  const file = path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json");
  const before = fs.statSync(file).mtimeMs;
  assert.equal(purgeSnippetCases({ root: f.root, projectKey: f.projectKey }), 0);
  assert.equal(fs.statSync(file).mtimeMs, before);
  assert.equal(purgeSnippetCases({ root: f.root, projectKey: null }), 0);
});

test("with the sealed snippets setting the purge leaves the snippet cases alone (CLI eval)", SEALED, async (t) => {
  const f = fresh();
  writeSealedPackSettings(f.root, { "evolve.log": "snippets" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(f.root, ...rel), { force: true }); });
  writeSet({ root: f.root, projectKey: f.projectKey, skill: "release", cases: [{ id: "aaaaaaa1", text: SNIP_OWN, expect: "fire", src: "snippet", split: "train" }], source: "synthetic+snippets" });
  assert.equal(await skillsMain(["eval", "release"], { out: () => {}, err: () => {}, env: f.env, cwd: f.project }), 0);
  assert.deepEqual(readSet({ root: f.root, projectKey: f.projectKey, skill: "release" }).cases.map((c) => c.id), ["aaaaaaa1"]);
});
