// The verification pack's skills (verification plan D1, P1): every entry skill's
// SKILL.md and every technique reference hold their required parts and stay in size.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "verify");
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const TECHNIQUES = { "verify-tests": ["unit", "functional", "component", "regression", "smoke", "coverage", "mutation", "property-based", "fuzz"] };
const MAX_REFERENCE_BYTES = 12 * 1024;

const skills = fs.readdirSync(PACK).filter((d) => fs.existsSync(path.join(PACK, d, "SKILL.md")));

// TODO(verify P5 integration): verify-ship's release-* and post-* references are
// written on sibling branches. Links to them are skipped only while NONE exist;
// as soon as one sibling file lands, every link must resolve (the skip expires).
const SHIP_REFS = path.join(PACK, "verify-ship", "references");
const shipSiblingsAbsent = () => !fs.existsSync(SHIP_REFS) || !fs.readdirSync(SHIP_REFS).some((f) => /^(release|post)-[\w-]+\.md$/.test(f));

function front(text) {
  text = text.replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "frontmatter between --- lines");
  const out = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([\w-]+): (.*)$/.exec(line);
    assert.ok(kv, `a key: value line: ${line}`);
    out[kv[1]] = kv[2].startsWith('"') ? JSON.parse(kv[2]) : kv[2];
  }
  return { meta: out, body: text.slice(m[0].length) };
}

test("the pack has its P1 entry skill", () => {
  assert.ok(skills.includes("verify-tests"), skills.join(", "));
});

test("every entry skill: named for its folder, model-invocable, triggers first, within the listing and body budgets", () => {
  for (const s of skills) {
    const { meta, body } = front(fs.readFileSync(path.join(PACK, s, "SKILL.md"), "utf8"));
    assert.equal(meta.name, s);
    assert.match(s, /^verify(-[a-z]+)?$/);
    assert.equal(meta["disable-model-invocation"], undefined, `${s}: the model picks it`);
    assert.match(meta.description, /\bUse (when|after|before)\b/, `${s}: says when to use it`);
    assert.ok(meta.description.indexOf("Use ") < 200, `${s}: triggers early in the description`);
    const listed = meta.description.length + (meta.when_to_use ?? "").length;
    assert.ok(listed <= 1536, `${s}: description + when_to_use is ${listed} chars`);
    assert.ok(body.split("\n").length < 500, `${s}: body under 500 lines`);
    for (const ref of body.match(/(?<!\/)references\/[\w.-]+\.md/g) ?? []) {
      // TODO(verify P5 integration): verify-ship's release-* and post-* references land
      // on sibling branches; drop this skip once all three are merged.
      if (s === "verify-ship" && /^references\/(release|post)-/.test(ref) && shipSiblingsAbsent()) continue;
      assert.ok(fs.existsSync(path.join(PACK, s, ref)), `${s}: ${ref} exists`);
    }
  }
});

test("every technique reference: the eight sections in order, a scaffold that says what was run, within size", () => {
  for (const s of skills) {
    const dir = path.join(PACK, s, "references");
    // Single source: a skill keeps its own _core.md/_evidence.md (verify-tests) or uses the shared ones.
    const shared = path.join(PACK, "verify-tests", "references");
    for (const f of ["_core.md", "_evidence.md"]) assert.ok(fs.existsSync(path.join(dir, f)) || fs.existsSync(path.join(shared, f)), `${s}: shared ${f}`);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
    if (TECHNIQUES[s]) assert.deepEqual(files.map((f) => f.slice(0, -3)).sort(), [...TECHNIQUES[s]].sort(), `${s}: one file per technique`);
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      assert.ok(Buffer.byteLength(text) <= MAX_REFERENCE_BYTES, `${s}/${f}: ${Buffer.byteLength(text)} bytes`);
      const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
      assert.deepEqual(heads, SECTIONS, `${s}/${f}: sections`);
      const scaffold = text.slice(text.indexOf("## Scaffold"));
      assert.match(scaffold, /\bRan\b/, `${s}/${f}: the scaffold says what was run`);
      assert.match(scaffold, /```/, `${s}/${f}: a concrete example`);
      assert.match(text, /_core\.md/, `${s}/${f}: points at the shared core`);
    }
  }
});

test("shared core and evidence format hold the parts every technique relies on", () => {
  const core = fs.readFileSync(path.join(PACK, "verify-tests", "references", "_core.md"), "utf8");
  for (const h of ["Detect", "Setup gate", "Trust check", "Evidence", "Universal anti-patterns", "The pyramid"]) assert.match(core, new RegExp(`^## \\d\\. ${h}`, "m"), h);
  const ev = fs.readFileSync(path.join(PACK, "verify-tests", "references", "_evidence.md"), "utf8");
  assert.match(ev, /no applicable technique/);
  assert.match(ev, /skipped \(budget: 60 s/);
  assert.match(ev, /exit <code>/);
});

// The tools the research's verification round confirmed (verification/r2-tools.md).
// A tool marked VERIFIED in a reference must be one of these; anything else says
// "probe at runtime" or "built in".
const R2_VERIFIED = ["Stryker", "mutmut", "cargo mutants", "cargo-mutants", "PIT", "pitest", "gremlins", "Jazzer", "Atheris", "ruff", "golangci-lint", "cargo-llvm-cov", "Schemathesis", "Playwright", "axe", "BackstopJS", "Lighthouse", "lhci", "ZAP", "pytm", "k6", "Locust", "conftest", "kubeconform", "hadolint", "toxiproxy", "promtool", "Argo Rollouts", "py-spy", "Kani"];

test("every VERIFIED tool mark names a tool from the verified research set", () => {
  for (const s of skills) {
    const dir = path.join(PACK, s, "references");
    for (const f of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of text.matchAll(/VERIFIED/g)) {
        const before = text.slice(0, m.index);
        const clause = before.slice(Math.max(before.lastIndexOf("\n"), before.lastIndexOf(". "), before.lastIndexOf("; ")));
        assert.ok(R2_VERIFIED.some((t) => clause.includes(t)), `${s}/${f}: VERIFIED mark without a verified tool: ${clause.trim()}`);
      }
    }
  }
});

// TODO(verify P5 integration): verify-ship's release-* and post-* references land on
// sibling branches; links to them are skipped while missing, until all three merge.
const pendingShip = (file, link) => file.includes(`${path.sep}verify-ship${path.sep}`) && /(^|\/)(release|post)-[\w-]+\.md$/.test(link) && shipSiblingsAbsent();

test("every link and reference path in the pack and its docs resolves", () => {
  const files = [];
  for (const s of skills) {
    files.push(path.join(PACK, s, "SKILL.md"));
    for (const f of fs.readdirSync(path.join(PACK, s, "references"))) files.push(path.join(PACK, s, "references", f));
  }
  const DOCS = path.join(PACK, "..", "..", "docs");
  files.push(path.join(DOCS, "verification.md"), path.join(DOCS, "COVERAGE.md"));
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/\]\(([^)#]+\.md)(#[^)]*)?\)/g)) if (!pendingShip(file, m[1])) assert.ok(fs.existsSync(path.resolve(path.dirname(file), m[1])), `${file}: link ${m[1]}`);
    // `other.md` inside a reference names a sibling reference; `references/x.md` in SKILL.md a file below it.
    const refDir = path.dirname(file);
    for (const m of text.matchAll(/`((?:references\/)?[\w-]+\.md)`/g)) {
      if (file.startsWith(DOCS)) continue;
      assert.ok(fs.existsSync(path.join(refDir, m[1])), `${file}: ${m[1]}`);
    }
  }
  // COVERAGE.md: every row marked done points at a file that exists.
  const cov = fs.readFileSync(path.join(DOCS, "COVERAGE.md"), "utf8");
  const done = [...cov.matchAll(/^\|[^\n]*?(verify-[a-z]+) → `(references\/[\w-]+\.md)`[^\n]*P1 done/gm)];
  assert.equal(done.length, 9);
  for (const [, skill, ref] of done) assert.ok(fs.existsSync(path.join(PACK, skill, ref)), `${skill}/${ref}`);
});
