// The verbs as a command: reads answer, writes print their plan first, and only the user's own
// terminal gets past it. The cases that need stand-ins for a terminal are skipped in an agent's shell,
// which refuses them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { ownVersion } from "../src/memory/own-version.mjs";
import { dataFor, everyKind, exists, read, skillItem, snapshot, world } from "../testkit/catalog-install.mjs";

const AGENT_SHELL = process.env.AD_TOOL_SHELL === "1";
if (!AGENT_SHELL) await import("./arm-seams.mjs");
const SEAM = { skip: AGENT_SHELL && "seam test: refused under AD_TOOL_SHELL=1" };

const USER = { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog: async () => assert.fail("no dialog in a terminal") };
const data = (t, items) => dataFor(t, items, { version: ownVersion() });

/** One command; -> { code, out, err }. `env` is added to the world's. */
async function run(w, dir, argv, { seams, env = {} } = {}) {
  const out = [];
  const err = [];
  const code = await catalogMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env: { ...w.env, ...env }, cwd: w.project, dirs: [dir], version: ownVersion(), seams });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("an agent's shell gets the plan and the command to type, and nothing is written", async (t) => {
  const w = world(t);
  const dir = data(t);
  const before = snapshot(w.home);
  const got = await run(w, dir, ["install", "orchard-check", "--yes"], { env: { AD_TOOL_SHELL: "1" } });
  assert.equal(got.code, 2);
  assert.match(got.out, /orchard-check/);
  assert.match(got.err, /your own terminal: run `npx -y \S+ catalog install orchard-check --yes` there\. Nothing changed\.$/);
  assert.deepEqual(snapshot(w.home), before);
  assert.equal(fs.existsSync(path.join(w.root, "memory", "catalog-base")), false);
});

test("no terminal is refused too, with no stand-in armed", async (t) => {
  const w = world(t);
  const got = await run(w, data(t), ["install", "orchard-check"]);
  assert.equal(got.code, 2);
  assert.match(got.err, /Nothing changed\.$/);
  assert.equal(exists(w.project, ".claude"), false);
});

test("plan, --dry-run and the read verbs need no terminal", async (t) => {
  const w = world(t);
  const dir = data(t);
  const before = snapshot(w.home);
  const plan = await run(w, dir, ["plan", "--bundle", "orchard-set"]);
  assert.equal(plan.code, 0, plan.err);
  assert.match(plan.out, /rollback: catalog uninstall orchard-check orchard-walk basket-note/);
  const dry = await run(w, dir, ["install", "orchard-check", "--dry-run"]);
  assert.equal(dry.code, 0, dry.err);
  assert.match(dry.out, /Dry run: nothing changed\.$/);
  assert.equal((await run(w, dir, ["plan", "no-such-item"])).code, 2);
  assert.equal((await run(w, dir, ["uninstall", "orchard-check"])).code, 1, "not installed is not done");
  assert.match((await run(w, dir, ["uninstall", "--all"])).out, /Nothing to change\./);
  assert.match((await run(w, dir, ["update"])).out, /Nothing to change\./);
  assert.match((await run(w, dir, ["status"])).out, /nothing/i);
  assert.equal((await run(w, dir, ["verify"])).code, 0);
  const doctor = await run(w, dir, ["doctor"]);
  assert.equal(doctor.code, 0, `${doctor.out}${doctor.err}`);
  assert.deepEqual(snapshot(w.home), before);
});

test("wrong words are usage errors", async (t) => {
  const w = world(t);
  const dir = data(t);
  for (const argv of [["install", "--nope"], ["install", "--scope", "team"], ["uninstall"], ["uninstall", "orchard-check", "--all"], ["pin"], ["pin", "a", "--version", "x"], ["update", "--keep-mine", "--merge"], ["status", "extra"], ["install", "--as"]]) {
    const got = await run(w, dir, argv);
    assert.equal(got.code, 2, argv.join(" "));
  }
});

test("in the user's terminal: install, status, pin, update, uninstall", SEAM, async (t) => {
  const w = world(t);
  const dir = data(t);
  const before = snapshot(w.home);
  const no = await run(w, dir, ["install", "orchard-check"], { seams: { ...USER, ask: async () => "" } });
  assert.equal(no.code, 1);
  assert.match(no.out, /Nothing changed\.$/);
  assert.deepEqual(snapshot(w.home), before);

  const yes = await run(w, dir, ["install", "orchard-check"], { seams: { ...USER, ask: async () => "y" } });
  assert.equal(yes.code, 0, yes.err);
  assert.match(yes.out, /installed 1 item\.[\s\S]*\/reload-skills/);
  assert.ok(exists(w.project, ".claude/skills/orchard-check/SKILL.md"));
  assert.match((await run(w, dir, ["status"])).out, /orchard-check/);

  const user = (argv, d = dir) => run(w, d, [...argv, "--yes"], { seams: USER });
  assert.equal((await user(["pin", "orchard-check"])).code, 0);
  const v2 = data(t, everyKind({ "orchard-check": skillItem("orchard-check", { v: 2, text: "Count twice.", links: { requires: ["crate-rule"] }, changes: [{ v: 2, date: "2026-12-21", note: "[content] Twice." }] }) }));
  assert.match((await user(["update"], v2)).out, /Nothing to change\./);
  assert.equal((await user(["unpin", "orchard-check"], v2)).code, 0);
  assert.equal((await user(["update"], v2)).code, 0);
  assert.match(read(w.project, ".claude/skills/orchard-check/SKILL.md"), /Count twice\./);
  assert.equal((await user(["uninstall", "--all"], v2)).code, 0);
  assert.deepEqual(snapshot(w.home), before);
});

test("data of another version is never written", SEAM, async (t) => {
  const w = world(t);
  const dir = dataFor(t);
  const out = [];
  const err = [];
  const code = await catalogMain(["install", "orchard-check", "--yes"], { out: (l) => out.push(l), err: (l) => err.push(l), env: w.env, cwd: w.project, dirs: [dir], version: "9.9.9", seams: USER });
  assert.equal(code, 2);
  assert.match(err.join("\n"), /9\.9\.9[\s\S]*Nothing changed\.$/);
  assert.equal(exists(w.project, ".claude"), false);
});
