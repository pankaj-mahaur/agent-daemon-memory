// packs-2 E1 review fixes: scratch that outlives its mode, forget and purge; the older-Claude-Code read-filter verdict; an index over its cap.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads, sid, walk } from "../testkit/skill-log-fixtures.mjs";
import { promptObserver, refreshTail, skillLogStep } from "../src/packs/evolve/hooks.mjs";
import { STATE_REL, forgetState, readState, sweepState } from "../src/packs/evolve/state.mjs";
import { sha12 } from "../src/packs/evolve/log.mjs";
import { forgetProject, purgeAll } from "../src/packs/stores.mjs";
import { readFilterVerdict, IF_SINCE, READ_PATHS_FIXED } from "../src/packs/evolve/readfilter.mjs";
import { INDEX_MAX_BYTES, readIndex, refreshIndex } from "../src/packs/skill-index.mjs";
import { packsMain, packsStatus, renderStatus } from "../src/packs/cli.mjs";

const fixtures = [];
const fresh = () => {
  const f = skillFixture();
  fixtures.push(f);
  return f;
};
after(() => fixtures.forEach((f) => f.cleanup()));
const scratchOf = (f, session) => path.join(f.root, ...STATE_REL, `${sha12(sid(f, session))}.json`);
const say = (f, session, t, env = f.env) => promptObserver.match(t, "claude", { typed: true }, Object.freeze({ input: payloads.prompt(f, session, t), env, host: "claude", plugin: true, now: Date.now() }));

test("the scratch records its project, and forget removes this project's scratch and no other's", async () => {
  const f = fresh();
  const g = fresh();
  await say(f, "s1", "the first prompt of this project");
  await say(g, "s2", "the first prompt of the other one");
  assert.equal(readState(f.root, sha12(sid(f, "s1"))).pk, f.projectKey);
  assert.ok(fs.existsSync(scratchOf(f, "s1")) && fs.existsSync(scratchOf(g, "s2")));
  const r = forgetProject(f.root, f.projectKey);
  assert.ok(r.removed.includes("skill-log-scratch"), JSON.stringify(r));
  assert.equal(fs.existsSync(scratchOf(f, "s1")), false);
  assert.ok(fs.existsSync(scratchOf(g, "s2")), "another project's scratch stays");
  assert.equal(forgetState(f.root, f.projectKey), 0);
});

test("a purge that keeps the key still clears the scratch", async () => {
  const f = fresh();
  if (f.root !== f.env.AD_ROOT && !process.env.AD_SKL_FORCE_PURGE) return; // a shared root here: the matrix runs this
  await say(f, "s3", "a prompt that leaves scratch behind");
  assert.ok(fs.existsSync(scratchOf(f, "s3")));
  purgeAll(f.root, { key: false });
  assert.equal(fs.existsSync(scratchOf(f, "s3")), false);
});

test("session start sweeps the scratch whatever the mode: every file with the log off, only old ones with it on", async () => {
  const f = fresh();
  await say(f, "s4", "a prompt before the log was switched off");
  const file = scratchOf(f, "s4");
  assert.ok(fs.existsSync(file));
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.ok(fs.existsSync(file), "on: a fresh file stays");
  const old = new Date(Date.now() - 3 * 86_400_000);
  fs.utimesSync(file, old, old);
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  assert.equal(fs.existsSync(file), false, "on: a file over two days old goes");
  await say(f, "s5", "another prompt before the switch");
  assert.ok(fs.existsSync(scratchOf(f, "s5")));
  await refreshTail({ opts: { cwd: f.project }, env: { ...f.env, AD_EVOLVE_LOG: "off" } });
  assert.equal(fs.existsSync(scratchOf(f, "s5")), false, "off: nothing of it is kept");
  assert.equal(sweepState(f.root, { all: true }), 0);
});

test("a snippet left in the scratch does not survive a mode that is not snippets", async () => {
  const f = fresh();
  await say(f, "s6", "first");
  const file = scratchOf(f, "s6");
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...j, x: "a snippet from when the mode was snippets" }));
  assert.equal(readState(f.root, sha12(sid(f, "s6"))).x, "a snippet from when the mode was snippets");
  await say(f, "s6", "the next prompt, with the mode back to on", f.env);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).x, undefined);
  f.skill("alpha", "Use when alpha work");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), x: "stale snippet" }));
  await skillLogStep({ input: payloads.skillTool(f, "s6", "alpha"), host: "claude", env: f.env });
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).x, undefined, "a fire clears it too");
});

test("readFilterVerdict: before 2.1.85 the filter is ignored (every Read spawns), up to 2.1.175 it may not match, from 2.1.176 it works, no version is said to be unknown", () => {
  assert.deepEqual([IF_SINCE, READ_PATHS_FIXED], ["2.1.85", "2.1.176"]);
  const v = (x) => readFilterVerdict(x);
  assert.equal(v("2.1.84").state, "unsupported");
  assert.match(v("2.1.84").note, /EVERY Read/);
  assert.equal(v("2.0.9").state, "unsupported");
  assert.equal(v("2.1.85").state, "unreliable");
  assert.equal(v("2.1.175").state, "unreliable");
  assert.equal(v("2.1.176").state, "ok");
  assert.equal(v("2.1.340").state, "ok");
  assert.equal(v("3.0.0").state, "ok");
  assert.equal(v("10.0.0").state, "ok");
  for (const x of [null, undefined, "", "banana", "v2"]) assert.equal(v(x).state, "unknown");
  assert.match(v(null).note, /not found/);
});

test("packs status says which of the three applies, from the Claude Code version it is given", async () => {
  const f = fresh();
  for (const [ver, re] of [["2.1.84", /predates the hook `if` filter/], ["2.1.120", /may not be logged/], ["2.1.340", /honours the SKILL\.md read filter/], [null, /version was not found/]]) {
    const s = await packsStatus({ env: f.env, home: f.home, cwd: f.project, claudeVersion: ver });
    assert.match(renderStatus(s), new RegExp(`Skill usage log:[\\s\\S]*SKILL\\.md reads: [^\\n]*${re.source}`));
    assert.equal(s.skillLog.mode, "on");
  }
  const out = [];
  await packsMain(["status", "--json"], { out: (l) => out.push(l), err: () => {}, env: f.env, cwd: f.project, home: f.home });
  assert.ok(JSON.parse(out.join("\n")).skillLog.readFilter.state);
});

test("an index over its cap is shortened until it fits, and is built once (not retried at every session start)", () => {
  const f = fresh();
  const dir = path.join(f.home, ".claude", "skills");
  for (let i = 0; i < 380; i++) {
    fs.mkdirSync(path.join(dir, `big-${i}`), { recursive: true });
    const words = Array.from({ length: 120 }, (_, k) => `word${i}x${k}longer`).join(" ");
    fs.writeFileSync(path.join(dir, `big-${i}`, "SKILL.md"), `---\nname: big-${i}\ndescription: Use when ${words}\n---\nbody\n`);
  }
  const r1 = refreshIndex({ root: f.root, projectKey: f.projectKey, cwd: f.project, env: f.env });
  assert.equal(r1.built, true);
  const file = path.join(f.root, "state", "packs", "skill-index", `${f.projectKey}.json`);
  assert.ok(fs.statSync(file).size <= INDEX_MAX_BYTES);
  assert.ok(readIndex({ root: f.root, projectKey: f.projectKey }).skills.length > 50);
  const r2 = refreshIndex({ root: f.root, projectKey: f.projectKey, cwd: f.project, env: f.env });
  assert.equal(r2.built, false, "the same signature is not rebuilt");
});

test("the index records the folders it was built from", () => {
  const f = fresh();
  f.skill("one", "Use when one thing");
  refreshIndex({ root: f.root, projectKey: f.projectKey, cwd: f.project, env: f.env });
  const idx = readIndex({ root: f.root, projectKey: f.projectKey });
  assert.ok(idx.roots.includes(path.join(f.home, ".claude", "skills")));
  assert.ok(walk(f.root).length > 0);
});
