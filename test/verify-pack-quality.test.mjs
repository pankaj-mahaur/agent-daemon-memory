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
  const text = readFileSync(join(dir, "SKILL.md"), "utf8").replace(/\r\n?/g, "\n");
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
    const text = readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    assert.deepEqual(heads, SECTIONS);
    assert.ok(text.includes("../../verify-tests/references/_core.md"));
    assert.ok(text.includes("../../verify-tests/references/_evidence.md"));
    assert.ok(text.split("\n").length < 300, `${t}.md is short`);
    const scaffold = text.slice(text.indexOf("## Scaffold"));
    assert.match(scaffold, /^\*\*(Ran|Not run):\*\* /m, "scaffold records what ran");
  });
}

const ALL_FILES = ["SKILL.md", ...TECHNIQUES.map((t) => `references/${t}.md`)];

test("every relative link in the pack resolves", () => {
  for (const f of ALL_FILES) {
    const text = readFileSync(join(dir, f), "utf8");
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(join(dir, dirname(f), target)), `${f} links missing ${target}`);
    }
  }
});

// Tools whose config/commands were checked against their docs (plan round r2).
const VERIFIED_TOOLS = ["ruff", "golangci-lint", "schemathesis", "kani", "k6", "locust", "py-spy",
  "stryker", "mutmut", "cargo-mutants", "pit", "gremlins", "jazzer.js", "atheris", "cargo-llvm-cov",
  "playwright", "backstopjs", "lighthouse ci", "zap", "pytm", "conftest", "kubeconform", "hadolint",
  "toxiproxy", "promtool", "argo rollouts"];

test("VERIFIED marks only on checked tools; CodeQL and clinic.js never defaults", () => {
  for (const f of ALL_FILES) {
    const text = readFileSync(join(dir, f), "utf8");
    for (const line of text.split("\n")) {
      if (/VERIFIED:/.test(line) || /\(VERIFIED/.test(line)) {
        const before = line.slice(0, line.indexOf("VERIFIED")).toLowerCase();
        assert.ok(VERIFIED_TOOLS.some((t) => before.includes(t)), `${f}: VERIFIED on an unchecked tool: ${line}`);
      }
      if (/codeql/i.test(line)) assert.match(line, /never a default/i, `${f}: CodeQL must be marked never a default`);
      if (/clinic/i.test(line)) assert.match(line, /not a default/i, `${f}: clinic.js must be marked not a default`);
    }
  }
});

test("download rule: no blanket permission for npx/uvx runs", () => {
  for (const f of ALL_FILES) {
    const text = readFileSync(join(dir, f), "utf8").replace(/\s+/g, " ");
    assert.ok(!/runs that write no repo files are allowed/i.test(text), `${f}: old npx/uvx wording`);
  }
  const skill = readFileSync(join(dir, "SKILL.md"), "utf8").replace(/\s+/g, " ");
  assert.match(skill.replace(/\s+/g, " "), /Any download [^.]*is skipped and reported, unless the user already asked for it/);
});
