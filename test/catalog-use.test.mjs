// `catalog use`: a template or a rule as a file of the user's own. --print writes nothing; a file is
// only ever created, never written over, and only from the user's own terminal.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { listInstalls } from "../src/catalog/runtime/installed.mjs";
import { applyUse, planUse, useLines } from "../src/catalog/runtime/use.mjs";
import { ownVersion } from "../src/memory/own-version.mjs";
import { dataFor, everyKind, exists, read, snapshot, world } from "../testkit/catalog-install.mjs";

const AGENT_SHELL = process.env.AD_TOOL_SHELL === "1";
if (!AGENT_SHELL) await import("./arm-seams.mjs");
const SEAM = { skip: AGENT_SHELL && "seam test: refused under AD_TOOL_SHELL=1" };
const USER = { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog: async () => assert.fail("no dialog in a terminal") };
const data = (t) => dataFor(t, everyKind(), { version: ownVersion() });

async function run(w, dir, argv, { seams, env = {} } = {}) {
  const out = [];
  const err = [];
  const code = await catalogMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env: { ...w.env, ...env }, cwd: w.project, dirs: [dir], version: ownVersion(), seams });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("--print gives a rule's text and the pointer line and writes nothing, from anywhere", async (t) => {
  const w = world(t);
  const dir = data(t);
  const before = snapshot(w.home);
  for (const argv of [["use", "crate-rule", "--print"], ["use", "crate-rule"]]) {
    const got = await run(w, dir, argv, { env: { AD_TOOL_SHELL: "1" } });
    assert.equal(got.code, 0, got.err);
    assert.match(got.out, /^# Crate rule\n[\s\S]*Never stack wet crates\.\n\nFollow docs\/rules\/crate-rule\.md\.$/);
  }
  const template = await run(w, dir, ["use", "basket-note", "--print"]);
  assert.match(template.out, /^# Note \{basket\}[\s\S]*The count\.$/);
  assert.doesNotMatch(template.out, /Follow /);
  assert.deepEqual(snapshot(w.home), before);
  assert.equal(fs.existsSync(path.join(w.root, "memory")), false);
});

test("a template goes to docs/templates, a rule to docs/rules, create-only and untracked", async (t) => {
  const w = world(t);
  const dir = data(t);
  const template = planUse(w.ctx(dir, { version: ownVersion() }), { ids: ["basket-note"] });
  assert.match(useLines(w.ctx(dir, { version: ownVersion() }), template).join("\n"), /write docs\/templates\/basket-note\.md/);
  assert.equal((await applyUse(w.ctx(dir, { version: ownVersion() }), { ids: ["basket-note"] })).done, true);
  assert.match(read(w.project, "docs/templates/basket-note.md"), /^# Note \{basket\}[\s\S]*\n<!-- catalog: basket-note v1 [0-9a-f]{12} -->\n$/);

  const ctx = w.ctx(dir, { version: ownVersion() });
  assert.equal((await applyUse(ctx, { ids: ["crate-rule"], out: "docs/rules/crate-rule.md" })).done, true);
  assert.match(read(w.project, "docs/rules/crate-rule.md"), /Never stack wet crates\./);
  assert.deepEqual(listInstalls(ctx), [], "a file of the user's own, not an install");
  for (const file of ["CLAUDE.md", "AGENTS.md", ".claude"]) assert.equal(exists(w.project, file), false);

  fs.writeFileSync(path.join(w.project, "docs/rules/crate-rule.md"), "mine\n");
  const again = await applyUse(ctx, { ids: ["crate-rule"], out: "docs/rules/crate-rule.md" });
  assert.notEqual(again.done, true);
  assert.match(again.refusals.join("; "), /nothing is written over/);
  assert.equal(read(w.project, "docs/rules/crate-rule.md"), "mine\n");
});

test("paths outside their folder, other kinds and no project are refused", (t) => {
  const w = world(t);
  const dir = data(t);
  const ctx = w.ctx(dir, { version: ownVersion() });
  const refused = (req, why, at = ctx) => assert.match(planUse(at, req).refusals.join("; "), why, JSON.stringify(req));
  for (const out of ["CLAUDE.md", "docs/CLAUDE.txt", "docs/x.md", "../x.md", "/etc/x.md", "docs/rules/../../CLAUDE.md", ".claude/rules/x.md"]) refused({ ids: ["crate-rule"], out }, /under docs\/rules\//);
  refused({ ids: ["basket-note"], out: "AGENTS.md" }, /under docs\//);
  refused({ ids: ["orchard-check"] }, /a template or a rule/);
  refused({ ids: ["nothing-here"] }, /nothing-here/);
  refused({ ids: ["basket-note"] }, /project folder/, w.ctx(dir, { cwd: w.home, version: ownVersion() }));
  fs.mkdirSync(path.join(w.home, "elsewhere"));
  fs.symlinkSync(path.join(w.home, "elsewhere"), path.join(w.project, "docs"));
  refused({ ids: ["basket-note"] }, /link/);
});

test("an agent's shell can't write one, and wrong words are usage errors", async (t) => {
  const w = world(t);
  const dir = data(t);
  const before = snapshot(w.home);
  for (const argv of [["use", "basket-note"], ["use", "crate-rule", "--out", "docs/rules/crate-rule.md"]]) {
    const got = await run(w, dir, [...argv, "--yes"], { env: { AD_TOOL_SHELL: "1" } });
    assert.equal(got.code, 2);
    assert.match(got.err, /your own terminal: run `npx -y \S+ catalog use .*--yes` there\. Nothing changed\.$/);
  }
  for (const argv of [["use"], ["use", "a", "b"], ["use", "crate-rule", "--print", "--out", "docs/rules/x.md"], ["use", "crate-rule", "--out"]]) assert.equal((await run(w, dir, argv)).code, 2, argv.join(" "));
  assert.deepEqual(snapshot(w.home), before);
});

test("in the user's terminal the file is made and the pointer line is named", SEAM, async (t) => {
  const w = world(t);
  const dir = data(t);
  const got = await run(w, dir, ["use", "crate-rule", "--out", "docs/rules/crate-rule.md", "--yes"], { seams: USER });
  assert.equal(got.code, 0, got.err);
  assert.match(got.out, /Follow docs\/rules\/crate-rule\.md\./);
  assert.ok(exists(w.project, "docs/rules/crate-rule.md"));
  const again = await run(w, dir, ["use", "crate-rule", "--out", "docs/rules/crate-rule.md", "--yes"], { seams: USER });
  assert.equal(again.code, 2);
});
