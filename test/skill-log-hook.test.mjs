// packs-2 E1: the skill usage log's fire rows. A Skill tool call, a typed /skill and a SKILL.md read each append one capped line that
// holds hashes and names only; the same skill twice in one turn is one fire; a payload that is not a skill fire writes nothing.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { skillLogStep, firedBy, promptObserver } from "../src/packs/evolve/hooks.mjs";
import { readUsage, LINE_MAX } from "../src/packs/evolve/log.mjs";

const fx = skillFixture();
after(() => fx.cleanup());
const fire = (input, extra = {}) => skillLogStep({ input, host: "claude", env: fx.env, ...extra });
const events = () => readUsage({ root: fx.root, projectKey: fx.projectKey }).events;

test("firedBy: the three Claude payloads, and nothing else", () => {
  assert.deepEqual(firedBy(payloads.skillTool(fx, "s1", "alpha")), { name: "alpha", src: "tool" });
  assert.deepEqual(firedBy(payloads.skillTool(fx, "s1", "plug:alpha")), { name: "plug:alpha", src: "tool" });
  assert.deepEqual(firedBy(payloads.slash(fx, "s1", "beta", "some args")), { name: "beta", src: "slash" });
  assert.deepEqual(firedBy(payloads.read(fx, "s1", "/x/skills/gamma/SKILL.md")), { name: "gamma", src: "read" });
  assert.equal(firedBy(payloads.read(fx, "s1", "/x/skills/gamma/notes.md")), null);
  assert.equal(firedBy({ hook_event_name: "UserPromptExpansion", expansion_type: "mcp_prompt", command_name: "x" }), null);
  assert.equal(firedBy(payloads.skillTool(fx, "s1", "bad name; rm -rf /")), null);
  assert.equal(firedBy({ tool_name: "Bash", tool_input: { command: "ls" } }), null);
});

test("a Skill-tool call, a slash skill and a SKILL.md read each append one line of hashes and names", async () => {
  fx.skill("alpha", "Use when alpha work", { version: "3" });
  const { refreshTail } = await import("../src/packs/evolve/hooks.mjs");
  await refreshTail({ opts: { cwd: fx.project }, env: fx.env });
  await fire(payloads.skillTool(fx, "s1", "alpha", "pid1"));
  await fire(payloads.slash(fx, "s1", "beta", "SECRET ARGS here"));
  await fire(payloads.read(fx, "s1", "/home/u/skills/gamma/SKILL.md"));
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
  assert.equal(fs.statSync(path.join(dir, file)).mode & 0o077, 0, "private");
});

test("the same skill twice in one turn (a /skill, then the model reads its file) is one fire; a new turn is a new fire", async () => {
  const f = skillFixture();
  try {
    const run = (input) => skillLogStep({ input, host: "claude", env: f.env });
    await run(payloads.slash(f, "s9", "delta"));
    await run(payloads.read(f, "s9", "/h/skills/delta/SKILL.md"));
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
