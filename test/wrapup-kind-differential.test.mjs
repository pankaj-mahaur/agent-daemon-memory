// The kind registry must not change what any existing kind answers. The golden file was generated from the tree before the
// registry (commit 2740b57) by testkit/wrapup-kinds-corpus.mjs: validation, content screen, review lines, target resolution,
// base hash, diff and preview for a corpus of valid, invalid and edge proposals of every kind.
// One answer changed on purpose since: a handoff proposal is bound to no branch, so its view has no "unbound" line.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snapshot } from "../testkit/wrapup-kinds-corpus.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const golden = JSON.parse(fs.readFileSync(path.join(ROOT, "test/fixtures/wrapup/kinds-golden.json"), "utf8"));

test("every answer of the kind-specific code equals the pre-registry golden snapshot", async () => {
  const now = await snapshot(ROOT);
  for (const key of Object.keys(golden)) assert.deepEqual(now[key], golden[key], `section ${key}`);
  assert.deepEqual(Object.keys(now), Object.keys(golden));
});

test("the golden corpus covers every kind and a refusal, an edit, a new file and a rewrite", () => {
  const kinds = new Set(golden.validate.filter((v) => v.ok).map((v) => v.p.kind));
  assert.deepEqual([...kinds].sort(), [...golden.names].sort());
  assert.ok(golden.validate.some((v) => !v.ok));
  assert.ok(golden.resolve.some((r) => r.ok && r.p.rewritten_from), "a draft rewritten into an update");
  assert.ok(golden.resolve.some((r) => r.ok === false));
});
