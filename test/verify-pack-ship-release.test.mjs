// Shape lint for the verify-ship release references: eight sections in order,
// shared and safety links, size, and a recorded scaffold run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "skills", "verify", "verify-ship", "references");
const REFS = ["canary", "monitoring", "traffic-shaping", "feature-flags", "exception-tracking"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];

for (const r of REFS) {
  test(`release-${r}: sections, links, size, scaffold`, () => {
    const file = join(dir, `release-${r}.md`);
    assert.ok(existsSync(file), `release-${r}.md exists`);
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    assert.deepEqual(heads, SECTIONS);
    assert.ok(text.includes("../references/_safety.md"), "links _safety.md");
    assert.ok(text.includes("../../verify-tests/references/_core.md"));
    assert.ok(text.includes("../../verify-tests/references/_evidence.md"));
    assert.ok(text.split("\n").length < 300, "short");
    assert.ok(Buffer.byteLength(text) < 12000, "under 12 KB");
    const scaffold = text.slice(text.indexOf("## Scaffold"));
    assert.match(scaffold, /\*\*Ran:\*\* /, "scaffold records what ran");
    assert.match(scaffold, /\*\*Result:\*\* /);
    assert.match(scaffold, /\*\*Trust check:\*\* /);
  });
}

// Every relative link resolves. _safety.md is written in a sibling PR; until it
// lands on this branch, only that one target may be missing.
const PENDING = new Set([join(dir, "_safety.md")]);
for (const r of REFS) {
  test(`release-${r}: relative links resolve`, () => {
    const text = readFileSync(join(dir, `release-${r}.md`), "utf8");
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      const abs = join(dir, target);
      assert.ok(existsSync(abs) || PENDING.has(abs), `${target} resolves`);
    }
  });
}
