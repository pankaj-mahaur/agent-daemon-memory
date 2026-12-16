// packs-2 E1: the skill usage log's fire rows. A Skill tool call, a typed /skill and a SKILL.md read each append one capped line that
// holds hashes and names only; the same skill twice in one turn is one fire; a payload that is not a skill fire writes nothing.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { skillLogStep, firedBy, promptObserver, refreshTail } from "../src/packs/evolve/hooks.mjs";
import { readUsage, LINE_MAX } from "../src/packs/evolve/log.mjs";

const fx = skillFixture();
after(() => fx.cleanup());
const fire = (input, extra = {}) => skillLogStep({ input, host: "claude", env: fx.env, ...extra });
const events = () => readUsage({ root: fx.root, projectKey: fx.projectKey }).events;

test("firedBy: the three Claude payloads, and nothing else", () => {
  assert.deepEqual(firedBy(payloads.skillTool(fx, "s1", "alpha")), { name: "alpha", src: "tool" });
  assert.deepEqual(firedBy(payloads.skillTool(fx, "s1", "plug:alpha")), { name: "plug:alpha", src: "tool" });
  assert.deepEqual(firedBy(payloads.slash(fx, "s1", "beta", "some args")), { name: "beta", src: "slash" });
  assert.deepEqual(firedBy(payloads.read(fx, "s1", "/x/skills/gamma/SKILL.md")), { name: "gamma", src: "read", file: "/x/skills/gamma/SKILL.md" });
  assert.equal(firedBy(payloads.read(fx, "s1", "/x/skills/gamma/notes.md")), null);
  assert.equal(firedBy({ hook_event_name: "UserPromptExpansion", expansion_type: "mcp_prompt", command_name: "x" }), null);
  assert.equal(firedBy(payloads.skillTool(fx, "s1", "bad name; rm -rf /")), null);
  assert.equal(firedBy({ tool_name: "Bash", tool_input: { command: "ls" } }), null);
});

test("a Skill-tool call, a slash skill and a SKILL.md read each append one line of hashes and names", async () => {
  fx.skill("alpha", "Use when alpha work", { version: "3" });
  fx.skill("beta", "Use when beta work");
  const gammaFile = fx.skill("gamma", "Use when gamma work");
  await refreshTail({ opts: { cwd: fx.project }, env: fx.env });
  await fire(payloads.skillTool(fx, "s1", "alpha", "pid1"));
  await fire(payloads.slash(fx, "s1", "beta", "SECRET ARGS here"));
  await fire(payloads.read(fx, "s1", gammaFile));
  const ev = events();
  assert.deepEqual(ev.map((e) => [e.k, e.skill, e.src]), [["fire", "alpha", "tool"], ["fire", "beta", "slash"], ["fire", "gamma", "read"]]);
  assert.equal(ev[0].ver, "3", "the version comes from the index");
  for (const e of ev) {
    assert.match(e.session, /^[0-9a-f]{12}$/);
    assert.ok(Number.isInteger(e.t));
  }
  const dir = path.join(fx.root, "memory", "skill-usage", fx.projectKey);
  const [file] = fs.readdirSync(dir);
  assert.match(file, /^\d{4}-\d{2}\.jsonl$/);
  const text = fs.readFileSync(path.join(dir, file), "utf8");
  for (const l of text.trim().split("\n")) assert.ok(Buffer.byteLength(l) + 1 <= LINE_MAX, l);
  assert.doesNotMatch(text, /SECRET|ARGS|s1|pid1/, "no raw session id, prompt id or arguments");
  // Windows has no POSIX mode bits (stat reports 0o666 for any writable file).
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, file)).mode & 0o077, 0, "private");
});

test("the same skill twice in one turn (a /skill, then the model reads its file) is one fire; a new turn is a new fire", async () => {
  const f = skillFixture();
  try {
    const run = (input) => skillLogStep({ input, host: "claude", env: f.env });
    const deltaFile = f.skill("delta", "Use when delta work");
    await refreshTail({ opts: { cwd: f.project }, env: f.env });
    await run(payloads.slash(f, "s9", "delta"));
    await run(payloads.read(f, "s9", deltaFile));
    assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 1);
    // a new turn: the prompt observer counts it
    await promptObserver.match("next thing please do it now", "claude", { typed: true }, { input: payloads.prompt(f, "s9", "next thing please do it now"), env: f.env, plugin: true });
    await run(payloads.slash(f, "s9", "delta"));
    assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 2);
  } finally {
    f.cleanup();
  }
});

test("not on another host, not without a session, not for a folder ad does not know; none of it throws", async () => {
  const f = skillFixture();
  try {
    await skillLogStep({ input: payloads.skillTool(f, "s1", "alpha"), host: "codex", env: f.env });
    await skillLogStep({ input: { ...payloads.skillTool(f, "", "alpha") }, host: "claude", env: f.env });
    await skillLogStep({ input: { ...payloads.skillTool(f, "s1", "alpha"), cwd: path.join(f.tmp, "unknown-folder") }, host: "claude", env: f.env });
    await skillLogStep({ input: null, host: "claude", env: f.env });
    assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 0);
    await skillLogStep({ input: payloads.skillTool(f, "s1", "alpha"), host: "claude", env: null }); // (no env: the process's own; it must not throw)
  } finally {
    f.cleanup();
  }
});

test("`user:foo` and `foo` are one skill: one fire in a turn, and one count in the votes", async () => {
  const f = skillFixture();
  try {
    f.skill("foo", "Use when foo work");
    await refreshTail({ opts: { cwd: f.project }, env: f.env });
    await skillLogStep({ input: payloads.skillTool(f, "b1", "user:foo"), host: "claude", env: f.env });
    await skillLogStep({ input: payloads.skillTool(f, "b1", "foo"), host: "claude", env: f.env });
    const ev = readUsage({ root: f.root, projectKey: f.projectKey }).events;
    assert.equal(ev.length, 1);
    const { computeVotes } = await import("../src/packs/evolve/votes.mjs");
    const raw = [{ k: "fire", skill: "user:foo", session: "a".repeat(12), n: 1, t: 1_800_000_000, src: "tool" }, { k: "fire", skill: "foo", session: "a".repeat(12), n: 1, t: 1_800_000_001, src: "tool" }, { k: "fire", skill: "foo", session: "a".repeat(12), n: 2, t: 1_800_000_100, src: "tool" }];
    const m = computeVotes(raw, []);
    assert.deepEqual([...m.keys()], ["foo"]);
    assert.equal(m.get("foo").fires, 2, "the same fire under two names is one");
  } finally {
    f.cleanup();
  }
});

test("only a skill of this project is logged: a made-up name, a typed /word and a SKILL.md outside the skill folders are not", async () => {
  const f = skillFixture();
  try {
    f.skill("real", "Use when real work");
    await refreshTail({ opts: { cwd: f.project }, env: f.env });
    await skillLogStep({ input: payloads.skillTool(f, "m1", "invented-skill"), host: "claude", env: f.env });
    await skillLogStep({ input: payloads.slash(f, "m1", "clear"), host: "claude", env: f.env });
    const stray = path.join(f.tmp, "notes", "scripts", "SKILL.md");
    fs.mkdirSync(path.dirname(stray), { recursive: true });
    fs.writeFileSync(stray, "x");
    await skillLogStep({ input: payloads.read(f, "m1", stray), host: "claude", env: f.env });
    assert.deepEqual(readUsage({ root: f.root, projectKey: f.projectKey }).events, []);
    await skillLogStep({ input: payloads.skillTool(f, "m1", "real"), host: "claude", env: f.env });
    assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 1);
    // without an index nothing can be checked, and nothing is logged
    const g = skillFixture();
    try {
      await skillLogStep({ input: payloads.skillTool(g, "m2", "real"), host: "claude", env: g.env });
      assert.deepEqual(readUsage({ root: g.root, projectKey: g.projectKey }).events, []);
    } finally {
      g.cleanup();
    }
  } finally {
    f.cleanup();
  }
});

test("the prompt hook gets a frozen minimal view, and a correction is counted once per fire", async () => {
  const f = skillFixture();
  try {
    f.skill("foo", "Use when foo work");
    await refreshTail({ opts: { cwd: f.project }, env: f.env });
    const say = (t) => promptObserver.match(t, "claude", { typed: true }, Object.freeze({ input: payloads.prompt(f, "c9", t), env: f.env, host: "claude", plugin: true, now: Date.now() }));
    await say("do the first thing for me please now");
    await skillLogStep({ input: payloads.skillTool(f, "c9", "foo"), host: "claude", env: f.env });
    await say("No, that's wrong. Actually we use pnpm, not npm. Don't use npm here.");
    await say("No, that's wrong again. Actually we use yarn, not npm. Don't use npm at all.");
    assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.filter((e) => e.k === "corr").length, 1);
  } finally {
    f.cleanup();
  }
});
