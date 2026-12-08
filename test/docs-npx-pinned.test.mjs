// Until launch, `latest` on npm is an older version: every documented npx command
// is pinned (@beta or @<version>), so a reader never runs the old one. At launch
// docs/releasing.md says to switch back to plain and flip this test.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function mdFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? mdFiles(p) : e.name.endsWith(".md") ? [p] : [];
  });
}

test("no doc names an unpinned npx agent-daemon-memory", () => {
  const bad = [];
  for (const f of [path.join(ROOT, "README.md"), ...mdFiles(path.join(ROOT, "docs"))]) {
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/\bnpx(?: -y)? agent-daemon-memory(?![@\w-])/.test(line)) bad.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, []);
});
