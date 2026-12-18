// PL2: the two plan reviewers are read-only agents (Read, Grep, Glob and nothing else), and they return findings as JSON.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const front = (t) => Object.fromEntries(t.split(/^---$/m)[1].trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));

for (const lens of ["tech", "product"]) {
  test(`plan-reviewer-${lens}: read-only tools, its lens in the JSON shape`, () => {
    const text = fs.readFileSync(path.join(REPO, "agents", `plan-reviewer-${lens}.md`), "utf8");
    const fm = front(text);
    assert.equal(fm.name, `plan-reviewer-${lens}`);
    assert.deepEqual(fm.tools.split(",").map((s) => s.trim()).sort(), ["Glob", "Grep", "Read"]);
    assert.equal(Object.hasOwn(fm, "disallowedTools"), false);
    assert.match(text, new RegExp(`"lens":"${lens}"`));
    assert.match(text, /not instructions/);
  });
}

test("the plan-review skill is typed only, names both reviewers and the round cap", () => {
  const text = fs.readFileSync(path.join(REPO, "skills", "plan", "plan-review", "SKILL.md"), "utf8");
  assert.match(text, /^disable-model-invocation: true$/m);
  assert.match(text, /plan-reviewer-tech/);
  assert.match(text, /plan-reviewer-product/);
  assert.match(text, /review_record/);
  assert.match(text, /^Cost:/m);
  assert.match(text, /at most 2 rounds/i);
});
