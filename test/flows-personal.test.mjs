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

test("the owner's name appears in no flows source or golden (only a licence or author line outside them)", () => {
  const files = [...walk("flows"), ...walk("test/golden/flows"), ...walk("bench/flows-evals")];
  const hits = files.filter((f) => /\bpankaj\b|\bmahaur\b/i.test(fs.readFileSync(path.join(ROOT, f), "utf8")));
  assert.deepEqual(hits, []);
});
