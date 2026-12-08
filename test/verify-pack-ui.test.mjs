// verify-ui skill pack: frontmatter, size budgets, the 8 sections in every reference.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "verify", "verify-ui");
const REFS = ["acceptance", "ui-ux", "accessibility", "usability", "e2e-smoke"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n"); // Windows checkouts may use CRLF
const skill = read(path.join(ROOT, "SKILL.md"));

function field(name) {
  const m = skill.match(new RegExp(`^${name}: "((?:[^"\\\\]|\\\\.)*)"$`, "m"));
  assert.ok(m, `frontmatter has ${name}`);
  return JSON.parse(`"${m[1]}"`);
}

test("SKILL.md frontmatter: name, triggers first, description + when_to_use within 1,536 chars", () => {
  assert.match(skill, /^---\nname: verify-ui\n/);
  const desc = field("description");
  const when = field("when_to_use");
  assert.ok(desc.length + when.length <= 1536, `${desc.length + when.length} chars`);
  assert.ok(desc.startsWith("UI/component/page/style change"), "triggers are front-loaded");
  for (const t of ["accessibility", "visual change", "end-to-end flow", "before showing a UI as done"]) assert.ok(desc.includes(t), t);
});

test("SKILL.md body under 500 lines, routes to every reference and the shared core files", () => {
  assert.ok(skill.split("\n").length < 500);
  for (const r of REFS) assert.ok(skill.includes(`references/${r}.md`), r);
  assert.ok(skill.includes("../verify-tests/references/_core.md"));
  assert.ok(skill.includes("../verify-tests/references/_evidence.md"));
  assert.ok(skill.includes("verify.mjs"));
});

test("references: exactly the expected files", () => {
  assert.deepEqual(readdirSync(path.join(ROOT, "references")).sort(), ["_core.md", "_evidence.md", ...REFS.map((r) => `${r}.md`)].sort());
});

for (const r of REFS) {
  test(`reference ${r}: 8 sections in order, links core, sized`, () => {
    const text = read(path.join(ROOT, "references", `${r}.md`));
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(heads, SECTIONS);
    assert.ok(text.includes("../../verify-tests/references/_core.md"));
    assert.ok(text.includes("../../verify-tests/references/_evidence.md"));
    assert.ok(text.split("\n").length < 500);
    assert.match(text.split("## Scaffold")[1], /^\*\*Ran:\*\* /m);
  });
}

test("hard rules stay: no blind baselines, no usability pass claim", () => {
  assert.match(read(path.join(ROOT, "references", "ui-ux.md")), /Never accept new baselines without a human/);
  assert.match(read(path.join(ROOT, "references", "usability.md")), /NOT RUN/);
});

const FILES = ["SKILL.md", ...REFS.map((r) => `references/${r}.md`)];

test("every relative markdown link resolves", () => {
  for (const f of FILES) {
    const text = read(path.join(ROOT, f));
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(path.join(ROOT, path.dirname(f), target)), `${f} -> ${m[1]}`);
    }
  }
});

// Tools confirmed in the verified round of the tool research (plan r2-tools.md).
const R2_VERIFIED = ["Playwright", "@axe-core/playwright", "BackstopJS", "Lighthouse CI"];
test("every (VERIFIED) mark sits on a line naming a tool from the verified set", () => {
  let n = 0;
  for (const f of FILES) {
    for (const line of read(path.join(ROOT, f)).split("\n").filter((l) => l.includes("(VERIFIED)"))) {
      n++;
      assert.ok(R2_VERIFIED.some((tool) => line.includes(`${tool} (VERIFIED)`) || line.includes(`\`${tool}\` (VERIFIED)`)), `${f}: ${line}`);
    }
  }
  assert.ok(n >= 6);
});

test("absent-tool and suppression rules are present", () => {
  for (const f of FILES) {
    const text = read(path.join(ROOT, f));
    assert.match(text, /not run: tool absent/, f);
    assert.match(text, /approval/, f);
  }
});
