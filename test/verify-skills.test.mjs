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

// A Windows checkout may turn LF into CRLF: every parser here reads LF.
export const normalize = (text) => text.replace(/\r\n?/g, "\n");
const read = (file) => normalize(fs.readFileSync(file, "utf8"));

// The scaffold format of _core.md section 7, checked line by line.
const RAN = /^\*\*Ran:\*\* `[^`]+` \(.+\)$/m;
const NOT_RUN = /^\*\*Not run:\*\* (tool absent|needs a human or infra) \(.+\)$/m;
export function scaffoldErrors(section) {
  const errors = [];
  const head = section.slice(0, section.indexOf("```") < 0 ? undefined : section.indexOf("```"));
  if (RAN.test(head)) {
    if (!/^\*\*Result:\*\* \S/m.test(head)) errors.push("no **Result:** line");
    if (!/^\*\*Trust check:\*\* \S/m.test(head)) errors.push("no **Trust check:** line");
  } else if (NOT_RUN.test(head)) {
    if (!/^\*\*Validated:\*\* \S/m.test(head)) errors.push("no **Validated:** line");
  } else errors.push("no **Ran:** or **Not run:** line before the code block");
  if (!section.includes("```")) errors.push("no code block");
  return errors;
}

const skills = fs.readdirSync(PACK).filter((d) => fs.existsSync(path.join(PACK, d, "SKILL.md")));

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

test("every pack skill: named for its folder, only the router model-invocable, triggers first, within the listing and body budgets", () => {
  for (const s of skills) {
    const { meta, body } = front(read(path.join(PACK, s, "SKILL.md")));
    assert.equal(meta.name, s);
    assert.match(s, /^verify(-[a-z]+)?$/);
    // The router (verify-change) is the one skill the model picks; the technique skills are read through it (plan v16.2).
    if (s === "verify-change") assert.equal(meta["disable-model-invocation"], undefined, `${s}: the model picks it`);
    else assert.equal(meta["disable-model-invocation"], "true", `${s}: reached through the router, not listed`);
    assert.match(meta.description, /\bUse (when|after|before)\b/, `${s}: says when to use it`);
    assert.ok(meta.description.indexOf("Use ") < 200, `${s}: triggers early in the description`);
    const listed = meta.description.length + (meta.when_to_use ?? "").length;
    assert.ok(listed <= 1536, `${s}: description + when_to_use is ${listed} chars`);
    assert.ok(body.split("\n").length < 500, `${s}: body under 500 lines`);
    for (const ref of body.match(/(?<![\w/.])references\/[\w.-]+\.md/g) ?? []) assert.ok(fs.existsSync(path.join(PACK, s, ref)), `${s}: ${ref} exists`);
  }
});

test("every technique reference: the eight sections in order, a scaffold that says what was run, within size", () => {
  for (const s of skills) {
    if (s === "verify-change") continue; // the router holds no technique of its own
    const dir = path.join(PACK, s, "references");
    // One source: verify-tests holds the shared core and evidence format; other packs link to them.
    const core = s === "verify-tests" ? "_core.md" : "../../verify-tests/references/_core.md";
    if (s === "verify-tests") assert.ok(fs.existsSync(path.join(dir, "_core.md")) && fs.existsSync(path.join(dir, "_evidence.md")), `${s}: shared core and evidence format`);
    else {
      assert.ok(!fs.existsSync(path.join(dir, "_core.md")) && !fs.existsSync(path.join(dir, "_evidence.md")), `${s}: no copies of the shared core; link verify-tests' files`);
      const sk = read(path.join(PACK, s, "SKILL.md")) + fs.readdirSync(dir).map((f) => read(path.join(dir, f))).join("\n");
      for (const f of ["_core.md", "_evidence.md"]) assert.ok(sk.includes(`../../verify-tests/references/${f}`) || sk.includes(`../verify-tests/references/${f}`), `${s}: links verify-tests/references/${f}`);
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
    if (TECHNIQUES[s]) assert.deepEqual(files.map((f) => f.slice(0, -3)).sort(), [...TECHNIQUES[s]].sort(), `${s}: one file per technique`);
    for (const f of files) {
      const text = read(path.join(dir, f));
      assert.ok(Buffer.byteLength(text) <= MAX_REFERENCE_BYTES, `${s}/${f}: ${Buffer.byteLength(text)} bytes`);
      const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
      assert.deepEqual(heads, SECTIONS, `${s}/${f}: sections`);
      const scaffold = text.slice(text.indexOf("## Scaffold"));
      assert.deepEqual(scaffoldErrors(scaffold), [], `${s}/${f}: scaffold format (_core.md section 7)`);
      assert.ok(text.includes(core), `${s}/${f}: points at the shared core (${core})`);
    }
  }
});

test("shared core and evidence format hold the parts every technique relies on", () => {
  const core = read(path.join(PACK, "verify-tests", "references", "_core.md"));
  for (const h of ["Detect", "Setup gate", "Trust check", "Evidence", "Universal anti-patterns", "The pyramid"]) assert.match(core, new RegExp(`^## \\d\\. ${h}`, "m"), h);
  const ev = read(path.join(PACK, "verify-tests", "references", "_evidence.md"));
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
    if (s === "verify-change") continue; // the router holds no technique of its own
    const dir = path.join(PACK, s, "references");
    for (const f of fs.readdirSync(dir)) {
      const text = read(path.join(dir, f));
      for (const m of text.matchAll(/VERIFIED/g)) {
        const before = text.slice(0, m.index);
        const clause = before.slice(Math.max(before.lastIndexOf("\n"), before.lastIndexOf(". "), before.lastIndexOf("; ")));
        assert.ok(R2_VERIFIED.some((t) => clause.includes(t)), `${s}/${f}: VERIFIED mark without a verified tool: ${clause.trim()}`);
      }
    }
  }
});

test("every link and reference path in the pack and its docs resolves", () => {
  const files = [];
  for (const s of skills) {
    files.push(path.join(PACK, s, "SKILL.md"));
    if (fs.existsSync(path.join(PACK, s, "references"))) for (const f of fs.readdirSync(path.join(PACK, s, "references"))) files.push(path.join(PACK, s, "references", f));
  }
  const DOCS = path.join(PACK, "..", "..", "docs");
  files.push(path.join(DOCS, "verification.md"), path.join(DOCS, "COVERAGE.md"));
  for (const file of files) {
    const text = read(file);
    for (const m of text.matchAll(/\]\(([^)#]+\.md)(#[^)]*)?\)/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(file), m[1])), `${file}: link ${m[1]}`);
    // `other.md` inside a reference names a sibling reference; `references/x.md` in SKILL.md a file below it.
    const refDir = path.dirname(file);
    for (const m of text.matchAll(/`((?:\.\.\/|[\w-]+\/)*[\w-]+\.md)`/g)) {
      if (file.startsWith(DOCS)) continue;
      assert.ok(fs.existsSync(path.join(refDir, m[1])), `${file}: ${m[1]}`);
    }
  }
  // COVERAGE.md: every row 1..41 links the real pack file and is marked done.
  const cov = read(path.join(DOCS, "COVERAGE.md"));
  const rows = [...cov.matchAll(/^\| (\d+) \|([^\n]*)$/gm)];
  assert.deepEqual(rows.map((r) => Number(r[1])), Array.from({ length: 41 }, (_, i) => i + 1));
  for (const [, n, rest] of rows) {
    const links = [...rest.matchAll(/\]\((\.\.\/skills\/verify\/(verify-[a-z]+)\/references\/[\w-]+\.md)\)/g)];
    assert.ok(links.length >= 1, `row ${n}: links its reference file`);
    for (const [, link] of links) assert.ok(fs.existsSync(path.resolve(DOCS, link)), `row ${n}: ${link} resolves`);
    assert.match(rest, /\| done \(P[1245]\) \|\s*$/, `row ${n}: status`);
  }
});

test("CRLF files parse the same, and the scaffold format check catches what it should", () => {
  const lf = read(path.join(PACK, "verify-tests", "references", "unit.md"));
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.equal(normalize(crlf), lf);
  const sk = read(path.join(PACK, "verify-tests", "SKILL.md")).replace(/\n/g, "\r\n");
  assert.match(normalize(sk), /^---\n[\s\S]*?\n---\n/, "frontmatter found after normalizing");
  assert.deepEqual(scaffoldErrors(normalize(crlf).slice(lf.indexOf("## Scaffold"))), []);
  assert.deepEqual(scaffoldErrors("## Scaffold\n\nRan it.\n\n```js\n```"), ["no **Ran:** or **Not run:** line before the code block"]);
  assert.deepEqual(scaffoldErrors("## Scaffold\n\n**Ran:** `x` (node)\n**Result:** ok\n\n```js\n```"), ["no **Trust check:** line"]);
  assert.deepEqual(scaffoldErrors("## Scaffold\n\n**Not run:** tool absent (k6)\n**Validated:** `k6 inspect` parsed it\n\n```js\n```"), []);
});

// Tools the research could not verify (verification/r2-tools.md): named only next to
// "probe" or "at runtime", never with hard-coded flags taken on trust.
const R2_UNVERIFIED = ["fast-check", "Hypothesis", "proptest", "jqwik", "rapid", "Semgrep", "c8", "coverage.py", "JaCoCo", "Pact", "nuclei", "checkov", "Threat Dragon", "Testcontainers", "Flagger", "flagd", "Sentry", "OTel", "Chaos Mesh", "Litmus", "TLC", "Apalache", "Alloy", "Dafny", "cargo-fuzz", "-fuzztime"];

test("every unverified tool sits next to a probe-at-runtime mark", () => {
  for (const s of skills) {
    if (s === "verify-change") continue; // the router holds no technique of its own
    const dir = path.join(PACK, s, "references");
    for (const f of fs.readdirSync(dir)) {
      for (const line of read(path.join(dir, f)).split("\n")) {
        if (line.startsWith("    ") || line.startsWith("```")) continue;
        for (const t of R2_UNVERIFIED) if (new RegExp(`(^|[^\\w-])${t.replace(/[.-]/g, "\\$&")}([^\\w-]|$)`).test(line)) assert.match(line, /probe|at runtime/, `${s}/${f}: ${t} without a probe mark: ${line}`);
      }
    }
  }
});

test("COVERAGE.md numbers the chart's 41 techniques 1..41, stage counts 19 + 6 + 5 + 11", () => {
  const cov = read(path.join(PACK, "..", "..", "docs", "COVERAGE.md"));
  const nums = [...cov.matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
  assert.deepEqual(nums, Array.from({ length: 41 }, (_, i) => i + 1));
  for (const h of ["Pre-production (19)", "Deploy (6)", "Release (5)", "Post-release (11)"]) assert.ok(cov.includes(`## ${h}`), h);
});

test("one download rule across every pack: pinned tools or local images only, downloads are skipped unless asked for", () => {
  const core = read(path.join(PACK, "verify-tests", "references", "_core.md")).replace(/\s+/g, " ");
  assert.match(core, /only for tools already pinned in the repo's lockfile or config, or images already present locally/);
  assert.match(core, /Any download [^.]*is skipped and reported/);
  for (const s of skills) {
    if (s === "verify-change") continue; // the router holds no technique of its own
    const dir = path.join(PACK, s, "references");
    const files = [path.join(PACK, s, "SKILL.md"), ...(fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)) : [])];
    for (const f of files) {
      const text = read(f).replace(/\s+/g, " ");
      assert.doesNotMatch(text, /temporary `?(npx|uvx|docker)/i, `${f}: old temporary-run wording`);
      assert.doesNotMatch(text, /`(npx|uvx|docker)[^`]*`[^.;]*\bis fine\b/i, `${f}: a run allowed without the user's OK`);
    }
  }
});

test("the router (P6): front-loaded triggers, the plan step, every technique of COVERAGE.md linked, the honesty rules, modes", () => {
  const text = read(path.join(PACK, "verify-change", "SKILL.md"));
  const { meta, body } = front(text);
  assert.ok(meta.description.length + meta.when_to_use.length <= 1536);
  for (const t of ["before saying done", "after changing code", "which checks to run", "verify this change"]) assert.ok(meta.description.includes(t), `trigger: ${t}`);
  assert.match(body, /verify\.mjs" plan/);
  const coverage = read(path.join(PACK, "..", "..", "docs", "COVERAGE.md"));
  const refs = [...coverage.matchAll(/\(\.\.\/skills\/verify\/(verify-[a-z]+\/references\/[\w-]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(refs.length >= 41);
  for (const r of refs) {
    assert.ok(body.includes(`(../${r})`), `router links ${r}`);
    assert.ok(fs.existsSync(path.join(PACK, r)), `${r} exists`);
  }
  const rows = body.split("\n").filter((l) => /^\| \d+ \|/.test(l));
  assert.equal(rows.length, 41, "one row per technique");
  for (const rule of [/fresh evidence/, /Never fake a pass/, /Shared environments[^\n]*skip the check and report it/, /Downloads[^\n]*skip and report/]) assert.match(body, rule);
  for (const m of ["read-only", "auto", "nonstop"]) assert.ok(body.includes(`\`${m}\``), `mode ${m}`);
  assert.match(body, /`verifier` agent/);
  assert.match(body, /verify-plan/);
  assert.match(body, /verify-trust/);
});
