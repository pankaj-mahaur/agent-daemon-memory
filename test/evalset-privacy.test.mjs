// packs-2 E2 / D3 / plan 5.12: where an eval set may live and what it may hold. Never in the repository (seeding and scoring write nothing in the
// project), only in the ad root's `memory/skill-evals/<project>/`; sealed (a changed file reads as absent), private (0600), capped (30 cases of at
// most 160 characters), through no link, in the packs' store list (an export leaves it out, forget and purge remove it), and holding no typed
// text unless the user opted in.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, walk } from "../testkit/skill-log-fixtures.mjs";
import { skillMetas } from "../src/packs/skill-index.mjs";
import { MAX_CASES, effectiveSet, readSet, seedCases, writeSet } from "../src/packs/evolve/evalset.mjs";
import { gateReport } from "../src/packs/evolve/gate.mjs";
import { skillsMain } from "../src/packs/evolve/cli.mjs";
import { PACK_STORES, exportExcluded, forgetProject, isExportExcluded } from "../src/packs/stores.mjs";
import { RECORD_STORES, StoreRefusal } from "../src/packs/store.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture({ prefix: "ad-evalpriv-" });
  fixtures.push(f);
  f.skill("release", "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing", { scope: "project" });
  f.skill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
  return f;
};
after(() =>
  fixtures.forEach((f) => {
    fs.rmSync(path.join(f.root, "memory", "skill-evals", f.projectKey), { recursive: true, force: true });
    f.cleanup();
  })
);
const io = (f, out = [], err = []) => ({ out: (t) => out.push(t), err: (t) => err.push(t), env: f.env, cwd: f.project });

test("seeding and scoring write nothing in the repository; the set is in the ad root and nowhere else", async () => {
  const f = fresh();
  const project = walk(f.project);
  const out = [];
  assert.equal(await skillsMain(["seed", "release"], io(f, out)), 0, out.join("\n"));
  assert.equal(await skillsMain(["eval", "release"], io(f, out)), 0);
  assert.deepEqual(walk(f.project), project, "the project folder is unchanged");
  const file = path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json");
  assert.ok(fs.existsSync(file));
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o077, 0, "private: 0600");
  assert.deepEqual(walk(path.join(f.root, "memory", "skill-evals")).filter((p) => p.includes(f.projectKey)), [file], "that one file is all it made there");
});

test("the stored set holds synthetic text only: nothing but the skills' own descriptions", async () => {
  const f = fresh();
  assert.equal(await skillsMain(["seed", "release"], io(f)), 0);
  const rec = readSet({ root: f.root, projectKey: f.projectKey, skill: "release" });
  assert.ok(rec.cases.length > 0 && rec.cases.length <= MAX_CASES);
  const descriptions = skillMetas({ cwd: f.project, env: f.env }).map((m) => `${m.description} ${m.whenToUse}`.toLowerCase()).join(" ");
  for (const c of rec.cases) {
    assert.equal(c.src, "synthetic");
    assert.ok(c.text.length <= 160);
    assert.ok(descriptions.includes(c.text.toLowerCase()), `from a description: ${c.text}`);
  }
  assert.equal(rec.skill, "release");
  assert.equal(rec.source, "synthetic");
});

test("a set whose file was changed reads as absent, and the gate then builds a synthetic one itself", async () => {
  const f = fresh();
  assert.equal(await skillsMain(["seed", "release"], io(f)), 0);
  const file = path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json");
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  rec.cases[0].text = "an edited case that the seal never saw";
  fs.writeFileSync(file, JSON.stringify(rec));
  assert.equal(readSet({ root: f.root, projectKey: f.projectKey, skill: "release" }), null);
  const metas = skillMetas({ cwd: f.project, env: f.env });
  const me = metas.find((m) => m.name === "release");
  const set = effectiveSet({ root: f.root, projectKey: f.projectKey, meta: me, others: metas.filter((m) => m !== me), mode: "on" });
  assert.equal(set.stored, false);
  assert.ok(!set.cases.some((c) => c.text.includes("never saw")));
});

test("a record moved to another skill's name or another project does not verify (the seal is bound to its place)", async () => {
  const f = fresh();
  assert.equal(await skillsMain(["seed", "release"], io(f)), 0);
  const dir = path.join(f.root, "memory", "skill-evals", f.projectKey);
  fs.copyFileSync(path.join(dir, "release.json"), path.join(dir, "docs.json"));
  assert.equal(readSet({ root: f.root, projectKey: f.projectKey, skill: "docs" }), null, "another name");
  fs.mkdirSync(path.join(f.root, "memory", "skill-evals", "other-project"), { recursive: true });
  fs.copyFileSync(path.join(dir, "release.json"), path.join(f.root, "memory", "skill-evals", "other-project", "release.json"));
  assert.equal(readSet({ root: f.root, projectKey: "other-project", skill: "release" }), null, "another project");
  fs.rmSync(path.join(f.root, "memory", "skill-evals", "other-project"), { recursive: true, force: true });
});

test("a link in the way refuses: nothing is read or written through it", { skip: process.platform === "win32" && "symlinks need rights here" }, () => {
  const f = fresh();
  const elsewhere = path.join(f.tmp, "elsewhere");
  fs.mkdirSync(elsewhere, { recursive: true });
  fs.mkdirSync(path.join(f.root, "memory", "skill-evals"), { recursive: true });
  fs.symlinkSync(elsewhere, path.join(f.root, "memory", "skill-evals", f.projectKey), "dir");
  try {
    assert.throws(() => writeSet({ root: f.root, projectKey: f.projectKey, skill: "release", cases: [{ id: "00000001", text: "bump the version number", expect: "fire", src: "synthetic", split: "train" }], source: "synthetic" }), StoreRefusal);
    assert.deepEqual(fs.readdirSync(elsewhere), [], "nothing landed outside");
    assert.equal(readSet({ root: f.root, projectKey: f.projectKey, skill: "release" }), null);
  } finally {
    fs.rmSync(path.join(f.root, "memory", "skill-evals", f.projectKey), { force: true });
  }
});

test("the store is in the packs' list: an export leaves it out, and forgetting the project removes it", async () => {
  const f = fresh();
  assert.ok(Object.hasOwn(RECORD_STORES, "skill-evals"));
  assert.ok(PACK_STORES.some((s) => s.id === "skill-evals" && s.pack === "evolve"));
  assert.ok(exportExcluded().includes("memory/skill-evals"));
  assert.equal(isExportExcluded(f.root, path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json")), true);
  assert.equal(await skillsMain(["seed", "release"], io(f)), 0);
  const file = path.join(f.root, "memory", "skill-evals", f.projectKey, "release.json");
  assert.ok(fs.existsSync(file));
  forgetProject(f.root, f.projectKey);
  assert.ok(!fs.existsSync(file), "forget removed the project's sets");
});

test("scoring through the gate writes nothing at all: no set is made as a side effect", () => {
  const f = fresh();
  const file = path.join(f.project, ".claude", "skills", "release", "SKILL.md");
  const base = fs.readFileSync(file, "utf8");
  const before = walk(f.root);
  const r = gateReport({ cwd: f.project, env: f.env, name: "release", file, base, result: base.replace("1. one", "1. one") });
  assert.equal(r.ok, true);
  assert.deepEqual(walk(f.root).filter((p) => !before.includes(p)).filter((p) => p.includes(f.projectKey) || p.includes("skill-evals")), [], "a gate run stores no set");
});

test("a seed over many other skills stays inside the caps and holds no case twice", () => {
  const f = fresh();
  for (let i = 0; i < 80; i++) f.skill(`other-${i}`, `Use when topic${i} number${i} appears. Handle widget${i} carefully with gadget${i} tools. Always verify thing${i} before sending doodad${i} onward`);
  const metas = skillMetas({ cwd: f.project, env: f.env });
  const me = metas.find((m) => m.name === "release");
  const s = seedCases({ meta: me, others: metas.filter((m) => m !== me) });
  assert.ok(s.cases.length <= MAX_CASES);
  assert.equal(new Set(s.cases.map((c) => c.text.toLowerCase())).size, s.cases.length);
});
