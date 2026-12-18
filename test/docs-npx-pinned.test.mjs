// `latest` on npm is the launch version (3.5.1) from here on, so every documented npx command
// uses the plain name. A `@beta` tag would pin readers to the beta channel, which can lag or lead
// `latest`. docs/releasing.md ("At launch") says to drop the tag and keep this test forbidding it.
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

test("no doc pins npx agent-daemon-memory to @beta", () => {
  const bad = [];
  for (const f of [path.join(ROOT, "README.md"), ...mdFiles(path.join(ROOT, "docs"))]) {
    // releasing.md describes the beta soak of a coming release, so it may name the tag.
    if (path.basename(f) === "releasing.md") continue;
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/\bnpx(?: -y)? agent-daemon-memory@beta\b/.test(line)) bad.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, []);
});
