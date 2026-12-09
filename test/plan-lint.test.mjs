// PL1: plan lint (src/packs/plan/lint.mjs; plan 4.1): file list non-empty, acceptance present, each edit path exists, each new path's parent exists.
// Errors are rules of the record; warnings are facts about the tree. It reads no file's contents.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lintLines, lintPlan, pathProblem } from "../src/packs/plan/lint.mjs";

const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-lint-")));
after(() => fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
fs.writeFileSync(path.join(cwd, "src", "a.mjs"), "x\n");

const plan = (o = {}) => ({ files: [{ path: "src/a.mjs", mode: "edit" }], acceptance: ["it works"], ...o });
const rules = (r) => r.findings.map((f) => `${f.level}:${f.rule}`);

test("a good plan has no findings", () => {
  const r = lintPlan(plan({ files: [{ path: "src/a.mjs", mode: "edit" }, { path: "src/b.mjs", mode: "new" }] }), { cwd });
  assert.deepEqual(r, { ok: true, findings: [] });
  assert.deepEqual(lintLines(r), []);
});

test("an empty file list and missing acceptance are errors", () => {
  assert.deepEqual(rules(lintPlan(plan({ files: [] }), { cwd })), ["error:files-empty"]);
  assert.deepEqual(rules(lintPlan(plan({ acceptance: [] }), { cwd })), ["error:acceptance-missing"]);
  assert.deepEqual(rules(lintPlan({}, { cwd })).sort(), ["error:acceptance-missing", "error:files-empty"]);
  assert.equal(lintPlan(plan({ files: [] }), { cwd }).ok, false);
});

test("an edit path that does not exist is a warning, and the plan is still ok", () => {
  const r = lintPlan(plan({ files: [{ path: "src/missing.mjs", mode: "edit" }] }), { cwd });
  assert.deepEqual(rules(r), ["warn:edit-missing"]);
  assert.equal(r.ok, true);
  assert.match(lintLines(r)[0], /^lint warn: src\/missing\.mjs: marked edit but it does not exist yet$/);
});

test("a new path whose folder is missing, or that already exists, is a warning", () => {
  assert.deepEqual(rules(lintPlan(plan({ files: [{ path: "nope/dir/x.mjs", mode: "new" }] }), { cwd })), ["warn:new-parent-missing"]);
  assert.deepEqual(rules(lintPlan(plan({ files: [{ path: "src/a.mjs", mode: "new" }] }), { cwd })), ["warn:new-exists"]);
  assert.deepEqual(rules(lintPlan(plan({ files: [{ path: "src/fresh.mjs", mode: "new" }] }), { cwd })), []);
});

test("a path outside the project is an error: absolute, drive, home, or a .. segment", () => {
  for (const p of ["/etc/passwd", "C:\\x\\y", "~/secrets", "../x", "src/../../x", "src\\..\\..\\x"]) {
    const r = lintPlan(plan({ files: [{ path: p, mode: "edit" }] }), { cwd });
    assert.deepEqual(rules(r), ["error:path-outside"], p);
    assert.equal(r.ok, false);
  }
  assert.equal(pathProblem("src/a.mjs"), null);
  assert.equal(pathProblem("src/..hidden/x"), null, "a name that merely contains dots is fine");
});

test("a new file named by a pattern is an error; an edit pattern is allowed and not checked", () => {
  assert.deepEqual(rules(lintPlan(plan({ files: [{ glob: "src/*.mjs", mode: "new" }] }), { cwd })), ["error:new-glob"]);
  assert.deepEqual(rules(lintPlan(plan({ files: [{ glob: "src/**/*.mjs", mode: "edit" }] }), { cwd })), []);
});

test("a path listed twice is a warning", () => {
  assert.deepEqual(rules(lintPlan(plan({ files: [{ path: "src/a.mjs", mode: "edit" }, { path: "src/a.mjs", mode: "edit" }] }), { cwd })), ["warn:path-twice"]);
});

test("a link that points outside is not followed: only lstat looks, and the plan's own path decides", () => {
  if (process.platform === "win32") return;
  fs.symlinkSync("/etc", path.join(cwd, "lnk"));
  const r = lintPlan(plan({ files: [{ path: "lnk/passwd", mode: "edit" }] }), { cwd });
  // (the path is inside the project by name; it is only stat-ed, never read)
  assert.ok(r.findings.every((f) => f.level === "warn"));
});

test("without a project folder the path checks are skipped (the structure rules still run)", () => {
  assert.deepEqual(rules(lintPlan(plan({ files: [{ path: "src/missing.mjs", mode: "edit" }] }))), []);
  assert.deepEqual(rules(lintPlan(plan({ files: [] }))), ["error:files-empty"]);
});
