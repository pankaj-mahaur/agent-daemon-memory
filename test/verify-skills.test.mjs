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
    for (const ref of body.match(/references\/[\w.-]+\.md/g) ?? []) {
      // TODO(verify P5 integration): verify-ship's release-* and post-* references land
      // on sibling branches; drop this skip once all three are merged.
      if (s === "verify-ship" && /^references\/(release|post)-/.test(ref) && !fs.existsSync(path.join(PACK, s, ref))) continue;
      assert.ok(fs.existsSync(path.join(PACK, s, ref)), `${s}: ${ref} exists`);
    }
  }
});

test("every technique reference: the eight sections in order, a scaffold that says what was run, within size", () => {
  for (const s of skills) {
    const dir = path.join(PACK, s, "references");
    assert.ok(fs.existsSync(path.join(dir, "_core.md")) && fs.existsSync(path.join(dir, "_evidence.md")), `${s}: shared core and evidence format`);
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
