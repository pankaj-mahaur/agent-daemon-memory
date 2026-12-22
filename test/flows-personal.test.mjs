// No personal content in the flows text that ships or documents it (12 v16.2 M-D10): no Hinglish or
// other-script phrases, no machine paths. The sweep covers the preset, block, role and part sources,
// the workflows, the rendered goldens, the eval corpora and the bench README (the packs have their own
// sweep in flows-packs.test.mjs, with the owner's local private-name list kept out of the repository).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { personalHits } from "../src/flows/packs.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const walk = (d, out = []) => {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    const p = `${d}/${e.name}`;
    if (e.isDirectory()) walk(p, out);
    else if (/\.(md|js|json|toml|yaml|txt)$/.test(e.name)) out.push(p);
  }
  return out;
};
const RULES = new Set(["devanagari", "hinglish", "machine-path", "ip-or-login", "email-or-handle"]);

test("flows sources, goldens and eval corpora hold no Hinglish, other-script text, machine path or address", () => {
  const files = [...walk("flows").filter((f) => !f.startsWith("flows/packs/")), ...walk("test/golden/flows"), ...walk("bench/flows-evals")];
  assert.ok(files.length > 100, `${files.length} files swept`);
  const hits = [];
  for (const f of files) for (const h of personalHits(f, fs.readFileSync(path.join(ROOT, f), "utf8"))) if (RULES.has(h.rule)) hits.push(`${f}:${h.line} [${h.rule}] ${h.text}`);
  assert.deepEqual(hits, []);
});

test("the owner's name appears in no flows or catalog source or golden (only a licence or author line outside them)", () => {
  const files = [...walk("flows"), ...walk("test/golden/flows"), ...walk("bench/flows-evals"), ...walk("catalog")];
  const hits = files.filter((f) => /\bpankaj\b|\bmahaur\b/i.test(fs.readFileSync(path.join(ROOT, f), "utf8")));
  assert.deepEqual(hits, []);
});

test("shipped flows and catalog text names no private plan section, decision id or coordinator note", () => {
  const code = (d) => walkAny(d);
  const files = [
    ...code("src/flows"), ...code("src/skill-copy"), ...code("flows"), ...code("catalog"), ...code("src/catalog"), ...code("test/golden/flows"), ...code("bench/flows-evals"),
    ...fs.readdirSync(path.join(ROOT, "src/memory")).filter((f) => /^flow-/.test(f)).map((f) => `src/memory/${f}`),
    "src/hooks/flows-verdict.mjs", "src/hooks/flows-skill-hints.mjs", "src/mcp/flow-tools.mjs", "scripts/build-host-packages.mjs", "scripts/build-flows-packs.mjs", "scripts/release-flows-check.mjs", "CHANGELOG.md", "docs/releasing.md",
  ];
  const PRIVATE = /plugin-skills-workflows|\b12 v16|\bv1[56]\.\d\b|\bFD\d{1,2}\b|\bM-D\d+\b|\bS-(?:FB|WF|PLUGIN|RUN|TAG|VX|MOCK|CAPTURE|SUBHOOK|TIER|INJECT)\b|[Cc]oordinator|\b\d\d §|§\s?\d|\(owner,? \d|owner decision/;
  const hits = [];
  const scan = (list, re) => {
    for (const f of list) fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").forEach((line, i) => re.test(line) && hits.push(`${f}:${i + 1} ${line.trim().slice(0, 100)}`));
  };
  scan(files, PRIVATE);
  // The catalog's code also names no decision, part, milestone or wave id of its plan.
  const catalogCode = [
    ...code("src/catalog"), "scripts/check-catalog.mjs", "scripts/catalog-migrate-v1.mjs", "scripts/check-flows-personal.mjs", "testkit/catalog-tree.mjs",
    ...fs.readdirSync(path.join(ROOT, "test")).filter((f) => /^catalog-.*\.test\.mjs$/.test(f)).map((f) => `test/${f}`),
  ];
  scan(catalogCode, /\b(?:D\d{1,2}|P\d{1,2}|M\d|W\d)\b|\b[Tt]he card (?:lets|says)\b|\bplan \d/);
  assert.deepEqual(hits, []);
});

function walkAny(d, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    const p = `${d}/${e.name}`;
    if (e.isDirectory()) walkAny(p, out);
    else if (/\.(mjs|js|json|md|toml|txt|yaml)$/.test(e.name)) out.push(p);
  }
  return out;
}
