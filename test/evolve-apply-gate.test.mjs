// packs-2 E2: the gate runs again at APPLY, on the files as they are then. The report a proposal carries is a record of what submit saw: it is never
// trusted. A forged report (ok: true on an edit that regresses), a stale one (another skill was added since) and a report with the skill's
// own eval set changed since all give the same answer: the edit is judged now. A check that cannot run refuses (the gate fails closed).
// (The full apply, with the review token, is in evolve-apply-gate-flow.test.mjs: it needs the test seams.)

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld } from "../testkit/wrapup-fixtures.mjs";
import { runBeforeApply } from "../src/wrapup/apply.mjs";
import { registerKindsForTest } from "../src/wrapup/kinds.mjs";
import { resolveTarget } from "../src/wrapup/submit.mjs";
import { inventory } from "../src/wrapup/skills.mjs";
import { gateKind } from "../src/packs/evolve/gate.mjs";
import { skillMetas } from "../src/packs/skill-index.mjs";
import { writeSet } from "../src/packs/evolve/evalset.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";

const world = makeWorld({ prefix: "ad-applygate-" });
after(() => world.cleanup());
const P = world.project;
const skillFile = (name) => path.join(world.claudeDir, "skills", name, "SKILL.md");
const writeSkill = (name, description, body = "1. one\n2. two\n") => {
  fs.mkdirSync(path.dirname(skillFile(name)), { recursive: true });
  fs.writeFileSync(skillFile(name), `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
};
const RELEASE = "Use when preparing a release. Bump the version number, update the changelog file entries, and tag the release commit for publishing";
const ctxOf = (p) => ({ cwd: P, id: "p1", p, scope: "user", env: process.env, now: Date.now() });
const REGRESSING = { kind: "skill-update", target: "release", scope: "user", edits: [{ old: "Bump the version number, update the changelog file entries, and tag the release commit for publishing", new: "Handle miscellaneous things" }], append: "" };
const FORGED = { format: 1, skill: "release", ok: true, why: null, before: { train: "2/2", test: "2/2" }, after: { train: "2/2", test: "2/2" }, cases: 4, flips: [], steals: [] };

beforeEach(async () => {
  await world.reset();
  writeSkill("release", RELEASE);
  writeSkill("docs", "Write documentation pages for the public API reference. Use when the user asks to document a new endpoint");
  writeSkill("deploy", "Use when deploying the application to production servers. Run the smoke tests after the rollout finishes");
});

test("a forged report that says ok does not save an edit that regresses: it is refused at apply", async () => {
  const r = await runBeforeApply(ctxOf({ ...REGRESSING, gate: FORGED }));
  assert.equal(r?.ok, false);
  assert.match(r.why, /trigger check refuses this change now: the test-split score falls/);
});

test("an honest change passes the apply check, with or without a stored report", async () => {
  const ok = { kind: "skill-update", target: "release", scope: "user", edits: [{ old: "1. one", new: "1. one (check twice)" }], append: "" };
  assert.equal(await runBeforeApply(ctxOf(ok)), null);
  assert.equal(await runBeforeApply(ctxOf({ ...ok, gate: FORGED })), null);
});

test("a change that was fine at submit is refused at apply when another skill has been added since", async () => {
  const edit = { kind: "skill-update", target: "release", scope: "user", edits: [{ old: "publishing", new: "publishing. Also ship the production build to staging servers" }], append: "" };
  // submit time: nothing else wants those words
  const at = resolveTarget({ cwd: P, p: { ...edit, title: "t", why: "", evidence: [], confidence: 0.5 }, inv: inventory(P), env: process.env, cfg: undefined, notes: new Map() });
  assert.equal(at.ok, true, at.why);
  assert.equal(at.p.gate.ok, true);
  assert.equal(await runBeforeApply(ctxOf({ ...edit, gate: at.p.gate })), null);
  // later: a skill that owns exactly those prompts appears
  writeSkill("staging", "Use when you ship the production build to staging servers. Check the staging health page afterwards");
  const now = await runBeforeApply(ctxOf({ ...edit, gate: at.p.gate }));
  assert.equal(now?.ok, false);
  assert.match(now.why, /would now fire for \d prompts? from staging/);
});

test("a change is refused at apply when the skill's own eval set was extended since and the edit now fails it", async () => {
  const edit = { kind: "skill-update", target: "release", scope: "user", edits: [{ old: "update the changelog file entries", new: "update the changelog file" }], append: "" };
  assert.equal(await runBeforeApply(ctxOf(edit)), null, "the synthetic set built from the description does not see the loss");
  const root = adRoot();
  const projectKey = packProjectKey(P, { create: true });
  const cases = [
    { id: "b0000001", text: "update changelog entries before tagging", expect: "fire", src: "synthetic", split: "train" },
    { id: "b0000002", text: "update changelog entries before tagging", expect: "fire", src: "synthetic", split: "test" },
  ];
  writeSet({ root, projectKey, skill: "release", cases, source: "synthetic" });
  const r = await runBeforeApply(ctxOf(edit));
  assert.equal(r?.ok, false);
  assert.match(r.why, /trigger check refuses this change now/);
});

test("only changes to an existing skill are judged: a new skill and a doc pass through", async () => {
  assert.equal(await runBeforeApply(ctxOf({ kind: "skill-new", target: "fresh", body: "---\nname: fresh\ndescription: x\n---\n", scope: "user" })), null);
  assert.equal(await runBeforeApply(ctxOf({ kind: "doc-update", target: "README.md", edits: [], append: "x" })), null);
});

test("a pack's beforeApply that throws refuses the apply (fail closed), and one that returns nothing lets it pass", async () => {
  const off = registerKindsForTest([{ augment: ["doc-update"], beforeApply: () => { throw new Error("boom"); } }], "probe");
  try {
    const r = await runBeforeApply(ctxOf({ kind: "doc-update", target: "README.md", edits: [], append: "x" }));
    assert.equal(r?.ok, false);
    assert.match(r.why, /could not run, so nothing was applied/);
  } finally {
    off();
  }
  const off2 = registerKindsForTest([{ augment: ["doc-update"], beforeApply: () => undefined }, { augment: ["doc-update"], beforeApply: async () => ({ ok: false, why: "no doc today" }) }], "probe");
  try {
    assert.deepEqual(await runBeforeApply(ctxOf({ kind: "doc-update", target: "README.md", edits: [], append: "x" })), { ok: false, why: "no doc today" });
  } finally {
    off2();
  }
});

test("a beforeApply gets a frozen copy of the proposal: it cannot change what is applied", async () => {
  let seen;
  const off = registerKindsForTest([{ augment: ["doc-update"], beforeApply: (ctx) => { seen = ctx.p; try { ctx.p.target = "evil.md"; } catch {} return null; } }], "probe");
  try {
    const p = { kind: "doc-update", target: "README.md", edits: [], append: "x" };
    await runBeforeApply(ctxOf(p));
    assert.equal(Object.isFrozen(seen), true);
    assert.equal(p.target, "README.md");
  } finally {
    off();
  }
});

test("a resolve check may stamp only a field its pack owns, on a kind that field allows, as plain data: anything else it returns is dropped", () => {
  const upd = { kind: "skill-update", title: "t", why: "", evidence: [], confidence: 0.5, target: "release", scope: "user", edits: [{ old: "1. one", new: "1. one!" }], append: "" };
  const go = (p) => resolveTarget({ cwd: P, p, inv: inventory(P), env: process.env, cfg: undefined, notes: new Map() });
  // the owner, on a kind the field allows: kept (and nothing else it returned)
  const own = registerKindsForTest([{ augment: ["skill-update"], resolve: () => ({ ok: true, p: { target: "evil.md" }, kind: "doc-new", stamp: { gate: { ok: true, n: 1 }, target: "evil.md", secret: "x", gate2: 1 } }) }], "evolve");
  try {
    const r = go(upd);
    assert.equal(r.ok, true, r.why);
    assert.equal(r.p.target, "release");
    assert.equal(r.p.kind, "skill-update");
    assert.deepEqual(r.p.gate, { ok: true, n: 1 });
    assert.equal(r.p.secret, undefined);
  } finally {
    own();
  }
  // another pack: dropped (the real gate's own report stays)
  const other = registerKindsForTest([{ augment: ["skill-update"], resolve: () => ({ ok: true, stamp: { gate: { ok: true, forged: 1 } } }) }], "probe");
  try {
    const r = go(upd);
    assert.equal(r.p.gate.forged, undefined, "a probe pack cannot write the evolve pack's report");
    assert.equal(r.p.gate.skill, "release");
  } finally {
    other();
  }
  // the owner on a kind the field does not allow: dropped
  const wrongKind = registerKindsForTest([{ augment: ["doc-update"], resolve: () => ({ ok: true, stamp: { gate: { ok: true, n: 1 } } }) }], "evolve");
  try {
    fs.mkdirSync(path.join(P, "docs"), { recursive: true });
    const p = { kind: "doc-update", title: "t", why: "", evidence: [], confidence: 0.5, target: "docs/usage.md", edits: [], append: "extra line" };
    assert.equal(resolveTarget({ cwd: P, p, inv: [], env: process.env, cfg: undefined, notes: new Map() }).p.gate, undefined);
  } finally {
    wrongKind();
  }
  const huge = registerKindsForTest([{ augment: ["skill-update"], resolve: () => ({ ok: true, stamp: { gate: { x: "y".repeat(3000) } } }) }], "evolve");
  try {
    assert.equal(go(upd).p.gate.x, undefined, "a stamp over 2 KB is dropped");
  } finally {
    huge();
  }
});

test("the skill is found the way apply finds it, by folder: a folder `foo` that says `name: Foo` is still checked", async () => {
  fs.mkdirSync(path.dirname(skillFile("foo")), { recursive: true });
  fs.writeFileSync(skillFile("foo"), `---\nname: Foo\ndescription: ${RELEASE}\n---\n1. one\n`);
  const edit = { kind: "skill-update", target: "foo", scope: "user", edits: [{ old: "Bump the version number, update the changelog file entries, and tag the release commit for publishing", new: "Handle miscellaneous things" }], append: "" };
  const r = await runBeforeApply(ctxOf({ ...edit, gate: FORGED }));
  assert.equal(r?.ok, false);
  assert.match(r.why, /trigger check refuses this change now/);
  // and at submit
  const at = resolveTarget({ cwd: P, p: { ...edit, title: "t", why: "", evidence: [], confidence: 0.5 }, inv: inventory(P), env: process.env, cfg: undefined, notes: new Map() });
  assert.equal(at.ok, false);
  assert.match(at.why, /trigger check refuses this change/);
});

test("a skill change whose skill cannot be found is refused at apply, not waved through", async () => {
  for (const scope of ["user", "project", undefined]) {
    const r = await runBeforeApply(ctxOf({ ...REGRESSING, target: "no-such-skill", scope }));
    assert.equal(r?.ok, false, String(scope));
    assert.match(r.why, /cannot find the skill/);
  }
});

const ownRoot = adRoot() === world.root;
const SEALED = { skip: !ownRoot && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };

test("a change that was trigger-checked at submit is refused at apply when the packs were switched off since; one that never was is not", SEALED, async (t) => {
  writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(world.root, ...rel), { force: true }); });
  const ok = { kind: "skill-update", target: "release", scope: "user", edits: [{ old: "1. one", new: "1. one (check twice)" }], append: "" };
  const r = await runBeforeApply(ctxOf({ ...ok, gate: FORGED }));
  assert.equal(r?.ok, false);
  assert.match(r.why, /turn packs on or re-submit/);
  assert.equal(await runBeforeApply(ctxOf(ok)), null, "no stamp: the gate was off when it was proposed");
});

test("apply.mjs runs the pack check before the kind's own apply slot, after the record's signature and diff checks", () => {
  const src = fs.readFileSync(new URL("../src/wrapup/apply.mjs", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("async function applyLocked"));
  const at = (needle) => body.indexOf(needle);
  assert.ok(at("verifyRecord(") > 0 && at("verifyRecord(") < at("runBeforeApply(ctx)"), "after the signature");
  assert.ok(at("expectedDiff(") < at("runBeforeApply(ctx)"), "after the diff check");
  assert.ok(at("runBeforeApply(ctx)") < at('slotOf(p.kind, "apply")'), "before the write");
});

test("the gate row names the three skill kinds and is registered after the evidence checks", () => {
  assert.deepEqual([...gateKind.augment].sort(), ["skill-lesson", "skill-new", "skill-update"]);
  assert.equal(typeof gateKind.resolve, "function");
  assert.equal(typeof gateKind.beforeApply, "function");
  assert.ok(skillMetas({ cwd: P }).length >= 3);
});

test("applying a new skill takes a project lock from the check to the status written (two reviews cannot both pass the cap or the budget)", () => {
  const src = fs.readFileSync(new URL("../src/wrapup/apply.mjs", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export async function applyProposal"), src.indexOf("/** Why a record whose signature"));
  assert.match(body, /getProposal\(cwd, id\)\?\.kind === "skill-new"/);
  assert.match(body, /lock\(cwd, "new-skill"\)/);
  assert.ok(body.indexOf('lock(cwd, "new-skill")') < body.indexOf("await applyLocked("), "taken before the check and the write");
  assert.match(body, /finally \{\s*releaseSkills\?\.\(\);\s*release\(\);/, "released after, always");
  assert.match(src, /applied_scope: scope/, "the scope a new skill was applied to is recorded");
});
