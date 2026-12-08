// Shape lint for the verify-quality skill: entry skill size and description
// budget, one reference per technique, each with the eight sections.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "skills", "verify", "verify-quality");
const TECHNIQUES = ["lint", "static-analysis", "formal-verification", "contract", "benchmark", "performance"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];

function frontmatterField(text, key) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fm, "SKILL.md has frontmatter");
  const line = fm[1].split("\n").find((l) => l.startsWith(`${key}:`));
  if (!line) return "";
  const raw = line.slice(key.length + 1).trim();
  return raw.startsWith('"') ? JSON.parse(raw) : raw;
}

test("SKILL.md: name, description budget, size, links", () => {
  const text = readFileSync(join(dir, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(frontmatterField(text, "name"), "verify-quality");
  const desc = frontmatterField(text, "description");
  const when = frontmatterField(text, "when_to_use");
  assert.ok(desc.length > 0);
  assert.ok(desc.length + when.length <= 1536, `description+when_to_use is ${desc.length + when.length} chars`);
  assert.match(desc.slice(0, 120), /lint\/type errors/, "triggers front-loaded");
  assert.ok(text.split("\n").length < 500, "SKILL.md under 500 lines");
  assert.match(text, /verify\.mjs run/);
  assert.match(text, /verify\.mjs plan/);
  for (const t of TECHNIQUES) assert.ok(text.includes(`references/${t}.md`), `SKILL.md links ${t}`);
});

for (const t of TECHNIQUES) {
  test(`reference ${t}: eight sections in order, shared links, scaffold`, () => {
    const file = join(dir, "references", `${t}.md`);
    assert.ok(existsSync(file), `${t}.md exists`);
    const text = readFileSync(file, "utf8");
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    assert.deepEqual(heads, SECTIONS);
    assert.ok(text.includes("../../verify-tests/references/_core.md"));
    assert.ok(text.includes("../../verify-tests/references/_evidence.md"));
    assert.ok(text.split("\n").length < 300, `${t}.md is short`);
    const scaffold = text.slice(text.indexOf("## Scaffold"));
    assert.match(scaffold, /Result line|not run: tool absent/, "scaffold records what ran");
  });
}
