import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "skills", "verify", "verify-security");
const REFS = ["threat-modeling", "penetration", "static-security", "dependency-review", "security-regression"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const files = [["SKILL.md", path.join(DIR, "SKILL.md")], ...REFS.map((r) => [r, path.join(DIR, "references", `${r}.md`)])];
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "frontmatter present");
  const field = (k) => {
    const f = new RegExp(`^${k}:\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*$`, "m").exec(m[1]);
    return f ? JSON.parse(`"${f[1]}"`) : "";
  };
  return { name: field("name") || /^name:\s*(\S+)/m.exec(m[1])?.[1], description: field("description"), when: field("when_to_use") };
}

test("SKILL.md frontmatter: name, description + when_to_use <= 1536 chars, triggers first", () => {
  const fm = frontmatter(read(path.join(DIR, "SKILL.md")));
  assert.equal(fm.name, "verify-security");
  assert.ok(fm.description.length > 0 && fm.when.length > 0);
  assert.ok(fm.description.length + fm.when.length <= 1536, `length ${fm.description.length + fm.when.length}`);
  assert.match(fm.description.slice(0, 80), /auth, session or permissions change/);
});

test("SKILL.md opens with the safety block", () => {
  const body = read(path.join(DIR, "SKILL.md")).replace(/^---[\s\S]*?\n---\n/, "");
  const firstH2 = /^## (.+)$/m.exec(body)[1];
  assert.match(firstH2, /^Safety/);
  for (const rule of [/do not own/, /local or staging target only/, /explicit|says yes/, /exfiltrate/, /found credentials/]) {
    assert.match(body, rule);
  }
});

for (const [label, p] of files) {
  test(`${label}: all 8 sections in order, under 500 lines, links shared rules`, () => {
    const text = read(p);
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    let at = -1;
    for (const s of SECTIONS) {
      const i = heads.indexOf(s);
      assert.ok(i > at, `section "${s}" missing or out of order in ${label}`);
      at = i;
    }
    assert.ok(text.split("\n").length < 500);
    assert.match(text, /_core\.md/);
    assert.match(text, /_evidence\.md/);
  });
}

test("SKILL.md routes to every reference and uses the engine when present", () => {
  const text = read(path.join(DIR, "SKILL.md"));
  for (const r of REFS) assert.match(text, new RegExp(`references/${r}\\.md`));
  assert.match(text, /verify\.mjs/);
});

test("no reference stores a real-looking secret", () => {
  for (const [, p] of files) {
    const text = read(p);
    assert.doesNotMatch(text, /\bAKIA[0-9A-Z]{16}\b/);
    assert.doesNotMatch(text, /\bgh[pousr]_[A-Za-z0-9]{36,}\b/);
  }
});

test("every relative markdown link resolves", () => {
  for (const [label, p] of files) {
    for (const m of read(p).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      const target = m[1];
      if (/^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(path.resolve(path.dirname(p), target)), `${label}: broken link ${target}`);
    }
  }
});

// Tools confirmed against their docs in the plan's tool research (r2-tools.md).
const VERIFIED_TOOLS = new Set(["stryker", "mutmut", "cargo-mutants", "pit", "gremlins", "jazzer.js", "atheris", "ruff",
  "golangci-lint", "cargo-llvm-cov", "schemathesis", "playwright", "backstopjs", "lighthouse ci", "zap baseline", "pytm",
  "k6", "locust", "conftest", "kubeconform", "hadolint", "toxiproxy", "promtool", "argo rollouts", "py-spy", "kani"]);

test("every tool marked verified is in the verified set", () => {
  for (const [label, p] of files) {
    let n = 0;
    for (const m of read(p).matchAll(/([A-Za-z][\w.\-]*(?: [A-Za-z][\w.\-]*)?)\s*\(VERIFIED[):]/g)) {
      assert.ok(VERIFIED_TOOLS.has(m[1].trim().toLowerCase()), `${label}: "${m[1]}" marked verified but not in r2 set`);
      n++;
    }
    if (label === "penetration" || label === "threat-modeling") assert.ok(n > 0, `${label}: expected a verified tool`);
  }
});

test("downloads need the user's OK: the old blanket npx/uvx/docker wording is gone", () => {
  for (const [label, p] of files) {
    assert.doesNotMatch(read(p), /temporary npx, uvx or docker run that writes no repo files is fine/, label);
  }
  assert.match(read(path.join(DIR, "SKILL.md")), /any download[^.]*needs the user's OK first/);
});
