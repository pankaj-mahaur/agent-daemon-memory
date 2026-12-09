// PL1: the size score of a change (src/packs/plan/score.mjs; plan 4.1, decision D4). Each trigger, each exemption, no base = unknown.
// PL3's gate reads this; here only the scorer is held to the rule: 6 files, 300 lines, a config or schema path, 2 packages.

import { test } from "node:test";
import assert from "node:assert/strict";
import { THRESHOLDS, isConfigPath, isExempt, packageOf, scoreChange } from "../src/packs/plan/score.mjs";

const files = (n, dir = "src/app") => Array.from({ length: n }, (_, i) => `${dir}/f${i}.mjs`);
const stat = (paths, each = 1) => paths.map((path) => ({ path, added: each, deleted: 0 }));

test("the thresholds are the plan's: 6 files, 300 lines, 2 packages", () => {
  assert.deepEqual({ ...THRESHOLDS }, { files: 6, lines: 300, packages: 2 });
});

test("files: 5 is small, 6 is big", () => {
  assert.equal(scoreChange(files(5), stat(files(5))).level, "small");
  const s = scoreChange(files(6), stat(files(6)));
  assert.equal(s.level, "big");
  assert.deepEqual(s.reasons, ["6 files"]);
  assert.equal(s.files, 6);
});

test("lines: 299 is small, 300 is big (added and deleted both count); one file is enough", () => {
  assert.equal(scoreChange(["src/a.mjs"], [{ path: "src/a.mjs", added: 200, deleted: 99 }]).level, "small");
  const s = scoreChange(["src/a.mjs"], [{ path: "src/a.mjs", added: 200, deleted: 100 }]);
  assert.equal(s.level, "big");
  assert.deepEqual(s.reasons, ["300 changed lines"]);
  assert.equal(s.lines, 300);
});

test("without line counts only the other triggers apply (lines stay null)", () => {
  const s = scoreChange(["src/a.mjs"], null);
  assert.equal(s.level, "small");
  assert.equal(s.lines, null);
});

test("a binary file (null counts) adds no lines", () => {
  assert.equal(scoreChange(["a.png"], [{ path: "a.png", added: null, deleted: null, binary: true }]).lines, 0);
});

test("a config or schema path is big on its own", () => {
  for (const p of ["src/api/users.ts", "db/schema.sql", "src/schema-utils/x.ts", "db/migrations/001_add.sql", "vite.config.ts", "tsconfig.json", "docker-compose.yml", ".env.production"]) {
    const s = scoreChange([p], stat([p]));
    assert.equal(s.level, "big", p);
    assert.match(s.reasons[0], /config or schema path/, p);
  }
  assert.equal(scoreChange(["src/util/format.mjs"]).level, "small");
});

test("package.json counts as config only when its exports changed (the caller knows; the paths do not say)", () => {
  assert.equal(scoreChange(["package.json"]).level, "small");
  assert.equal(scoreChange(["package.json"], null, { exportsChanged: true }).level, "big");
  assert.equal(isConfigPath("package.json"), false);
  assert.equal(isConfigPath("sub/package.json", { exportsChanged: true }), true);
});

test("two packages are big; one package, or plain src and scripts folders, are not", () => {
  assert.equal(scoreChange(["packages/a/x.ts", "packages/b/y.ts"]).level, "big");
  assert.equal(scoreChange(["packages/a/x.ts", "packages/a/y.ts"]).level, "small");
  assert.equal(scoreChange(["src/x.mjs", "scripts/y.mjs", "bin/z.mjs"]).level, "small", "folders of one package are not packages");
  // with the package folders the caller found (their manifests), the longest root wins
  const roots = ["services/auth", "services/web", "tools"];
  assert.equal(scoreChange(["services/auth/a.go", "services/web/b.go"], null, { packageRoots: roots }).level, "big");
  assert.equal(scoreChange(["services/auth/a.go", "services/auth/b.go"], null, { packageRoots: roots }).level, "small");
  assert.equal(packageOf("services/auth/a.go", roots), "services/auth");
  assert.equal(packageOf("README.txt", roots), null);
});

test("exempt paths are not counted: docs, tests, the plan file, generated files and lock files", () => {
  const exempt = ["docs/guide.md", "README.md", "CHANGELOG.md", "test/a.test.mjs", "src/a.spec.ts", "tests/x.py", "testkit/y.mjs", "pkg/foo_test.go", "dist/bundle.js", "build/out.js", "src/app.min.js", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "src/__snapshots__/a.snap", "test/fixtures/x.golden.json", ".agent-daemon/plans/p-1.json", "src/generated/types.ts", "node_modules/x/y.js"];
  for (const p of exempt) assert.equal(isExempt(p), true, p);
  const s = scoreChange([...exempt, ...exempt.map((p) => `x/${p}`)], stat(exempt, 900));
  assert.equal(s.level, "small");
  assert.equal(s.files, 0);
  assert.equal(s.lines, 0);
  assert.ok(s.exempt >= exempt.length);
  for (const p of ["src/a.mjs", "lib/docs-viewer.mjs", "src/test-utils.mjs", "scripts/build.mjs"]) assert.equal(isExempt(p), false, p);
});

test("six files of which three are tests are three files: small", () => {
  const paths = [...files(3), "test/a.test.mjs", "test/b.test.mjs", "docs/x.md"];
  assert.equal(scoreChange(paths, stat(paths)).level, "small");
});

test("no base is unknown: a gate may warn on it and never blocks on it", () => {
  for (const base of [null, undefined]) {
    const s = scoreChange(base, null);
    assert.equal(s.level, "unknown");
    assert.deepEqual(s.reasons, ["no base to measure from"]);
  }
  assert.equal(scoreChange([], null).level, "small", "a base with nothing changed is small, not unknown");
});

test("paths are normalised: backslashes, a leading ./ and duplicates", () => {
  assert.equal(scoreChange(["src\\a.mjs", "./src/a.mjs", "src/a.mjs"]).files, 1);
  assert.equal(scoreChange(["docs\\x.md"]).files, 0);
});

test("several triggers are all reported", () => {
  const paths = [...files(6, "packages/a/src"), "packages/b/src/x.ts", "packages/b/src/schema.ts"];
  const s = scoreChange(paths, stat(paths, 50));
  assert.equal(s.level, "big");
  assert.equal(s.reasons.length, 4);
});
