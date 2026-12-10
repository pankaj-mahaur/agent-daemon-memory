// packs-2 E1 / D3: what the usage log may hold. evolve.log=off writes nothing at all (the log, the scratch, the index, the notice);
// no prompt text without `snippets` (a loosening: it needs the sealed setting); a line never passes 200 bytes; a month file stays under
// 2 MB; nothing is written inside the repository; a link in the way refuses.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads, sid, walk } from "../testkit/skill-log-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { skillLogStep, promptObserver, refreshTail } from "../src/packs/evolve/hooks.mjs";
import { appendUsage, buildLine, logMode, readUsage, LINE_MAX, MONTH_MAX, monthName, sha12 } from "../src/packs/evolve/log.mjs";
import { noticeAvailable } from "../src/packs/evolve/notice.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture();
  fixtures.push(f);
  return f;
};
after(() => fixtures.forEach((f) => f.cleanup()));
const prompt = (f, text, env = f.env) => promptObserver.match(text, "claude", { typed: true }, { input: payloads.prompt(f, "sp", text), env, plugin: true });
const SECRET = "my-private-prompt-about-the-quarterly-numbers ghp_abcdefghijklmnopqrstuvwxyz0123456789";
// The sealed settings need the ad root to be this test's own (AD_ROOT honoured, as under a plain node --test and in the nightly run). Inside an
// agent's shell the override is ignored on purpose and the root is shared, so these two wait for the matrix.
const ownRoot = () => { const f = skillFixture(); const ok = f.root === f.env.AD_ROOT; f.cleanup(); return ok; };
const SEALED = { skip: !ownRoot() && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };

test("evolve.log=off (the env can tighten) writes nothing: no log, no scratch, no index, no notice", async () => {
  const f = fresh();
  f.skill("alpha", "Use when alpha work happens in the alpha module");
  const env = { ...f.env, AD_EVOLVE_LOG: "off" };
  assert.equal(logMode({ env }), "off");
  const mine = () => walk(f.root).filter((p) => p.includes(f.projectKey) || p.includes(sha12(sid(f, "s1"))) || p.includes(sha12(sid(f, "sp"))) || p.includes("skill-log-notice"));
  const before = mine();
  await skillLogStep({ input: payloads.skillTool(f, "s1", "alpha"), host: "claude", env });
  await skillLogStep({ input: payloads.slash(f, "s1", "alpha"), host: "claude", env });
  await prompt(f, "alpha work in the alpha module please", env);
  await refreshTail({ opts: { cwd: f.project }, env });
  assert.deepEqual(mine(), before, "nothing of this project or session was written");
  assert.equal(noticeAvailable(env), false);
  assert.deepEqual(readUsage({ root: f.root, projectKey: f.projectKey }).events, []);
});

const sealed = (t, f, values) => {
  writeSealedPackSettings(f.root, values);
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(f.root, ...rel), { force: true }); });
};

test("packs.enabled=off reads as the log off", SEALED, (t) => {
  const f = fresh();
  sealed(t, f, { "packs.enabled": "off" });
  assert.equal(logMode({ env: f.env }), "off");
});

test("by default no prompt text is stored anywhere: not in the log, not in the scratch, not in the index", async () => {
  const f = fresh();
  f.skill("alpha", "Use when alpha work happens in the alpha module");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  await prompt(f, SECRET);
  await skillLogStep({ input: payloads.skillTool(f, "sp", "alpha"), host: "claude", env: f.env });
  await skillLogStep({ input: payloads.slash(f, "sp", "alpha", SECRET), host: "claude", env: f.env });
  const files = walk(f.root).filter((p) => !p.endsWith("wrapup.key"));
  assert.ok(files.some((p) => p.includes("skill-usage")) && files.some((p) => p.includes("skill-log")) && files.some((p) => p.includes("skill-index")));
  for (const p of files) {
    const t = fs.readFileSync(p, "utf8");
    assert.doesNotMatch(t, /quarterly|private-prompt|ghp_|abcdef0123/, p);
  }
  const ev = readUsage({ root: f.root, projectKey: f.projectKey }).events;
  assert.ok(ev.every((e) => e.x === undefined));
  const { promptHash } = await import("../src/packs/evolve/state.mjs");
  assert.ok(ev.some((e) => e.h === promptHash(f.root, SECRET)), "the prompt's salted hash is there");
  assert.ok(ev.every((e) => e.h !== sha12(SECRET)), "and it is not the plain hash a guess could check");
});

test("with the sealed snippets setting a short, secret-free snippet is stored, inside the line cap", SEALED, async (t) => {
  const f = fresh();
  sealed(t, f, { "evolve.log": "snippets" });
  f.skill("alpha", "Use when alpha work happens in the alpha module");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.equal(logMode({ env: f.env }), "snippets");
  await prompt(f, SECRET);
  await skillLogStep({ input: payloads.skillTool(f, "sp", "alpha"), host: "claude", env: f.env });
  const ev = readUsage({ root: f.root, projectKey: f.projectKey }).events;
  assert.equal(ev.length, 1);
  assert.match(ev[0].x, /^my-private-prompt/);
  assert.doesNotMatch(JSON.stringify(ev), /ghp_abcdef/);
  const file = path.join(f.root, "memory", "skill-usage", f.projectKey, fs.readdirSync(path.join(f.root, "memory", "skill-usage", f.projectKey))[0]);
  for (const l of fs.readFileSync(file, "utf8").trim().split("\n")) assert.ok(Buffer.byteLength(l) + 1 <= LINE_MAX);
});

test("a line is at most 200 bytes whatever it is given; a bad name or kind makes no line", () => {
  const long = "a".repeat(64);
  const l = buildLine({ k: "fire", t: 1_800_000_000, skill: long, ver: "1.2.3", session: sha12("s"), turn: "abcdef01", n: 12, src: "tool", h: sha12("p") });
  assert.ok(Buffer.byteLength(l) <= LINE_MAX);
  assert.equal(buildLine({ k: "fire", t: 1, skill: "has space" }), null);
  assert.equal(buildLine({ k: "other", t: 1, skill: "ok" }), null);
  assert.equal(buildLine({ k: "fire", t: 1, skill: "x".repeat(65) }), null);
  const withX = buildLine({ k: "fire", t: 1_800_000_000, skill: long, session: sha12("s"), turn: "abcdef01", n: 1, src: "tool", h: sha12("p"), x: "z".repeat(300) }, { snippets: true });
  assert.ok(Buffer.byteLength(withX) <= LINE_MAX);
  assert.doesNotMatch(buildLine({ k: "fire", t: 1, skill: "a", x: "secret words" }), /secret/, "no snippet unless the mode allows it");
});

test("a month file stops at 2 MB: the oldest half goes, the newest lines stay", () => {
  const f = fresh();
  const dir = path.join(f.root, "memory", "skill-usage", f.projectKey);
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.UTC(2026, 11, 10, 12);
  const file = path.join(dir, monthName(now));
  const line = (i) => JSON.stringify({ k: "fire", t: 1_800_000_000 + i, skill: "pad", n: i }) + "\n";
  const parts = [];
  let size = 0;
  for (let i = 0; size < MONTH_MAX - 30; i++) {
    const l = line(i);
    parts.push(l);
    size += Buffer.byteLength(l);
  }
  const body = parts.join("");
  fs.writeFileSync(file, body, { mode: 0o600 });
  const r = appendUsage({ root: f.root, projectKey: f.projectKey, mode: "on", now, rec: { k: "fire", t: Math.floor(now / 1000), skill: "newest", n: 1 } });
  assert.ok(r.ok && r.rotated);
  assert.ok(fs.statSync(file).size < MONTH_MAX);
  const ev = readUsage({ root: f.root, projectKey: f.projectKey, now }).events;
  assert.equal(ev.at(-1).skill, "newest");
  assert.ok(ev.length > 1000 && ev[0].n > 100, "the oldest lines are gone");
});

test("nothing is written inside the repository", async () => {
  const f = fresh();
  fs.writeFileSync(path.join(f.project, "keep.txt"), "x");
  f.skill("alpha", "Use when alpha work", { scope: "project" });
  const before = walk(f.project);
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  await prompt(f, "alpha work work work work");
  await skillLogStep({ input: payloads.skillTool(f, "sp", "alpha"), host: "claude", env: f.env });
  assert.deepEqual(walk(f.project), before);
});

test("a link where the log folder goes refuses the write", { skip: process.platform === "win32" }, () => {
  const f = fresh();
  const elsewhere = path.join(f.tmp, "elsewhere");
  fs.mkdirSync(elsewhere);
  fs.mkdirSync(path.join(f.root, "memory", "skill-usage"), { recursive: true });
  fs.symlinkSync(elsewhere, path.join(f.root, "memory", "skill-usage", f.projectKey));
  const r = appendUsage({ root: f.root, projectKey: f.projectKey, mode: "on", rec: { k: "fire", t: 1_800_000_000, skill: "a", n: 1 } });
  assert.equal(r.ok, false);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
  // a link as the month file itself
  const f2 = fresh();
  const dir = path.join(f2.root, "memory", "skill-usage", f2.projectKey);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(f2.tmp, "target.txt");
  fs.writeFileSync(target, "");
  fs.symlinkSync(target, path.join(dir, monthName(Date.now())));
  assert.equal(appendUsage({ root: f2.root, projectKey: f2.projectKey, mode: "on", rec: { k: "fire", t: Math.floor(Date.now() / 1000), skill: "a", n: 1 } }).ok, false);
  assert.equal(fs.readFileSync(target, "utf8"), "");
});
