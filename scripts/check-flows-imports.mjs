#!/usr/bin/env node
// Lists every relative import from src/flows/** and flows/** (and the flows-only files in the memory
// tree) whose target module is missing, or exists but does not export a named binding the importer
// takes. Exit 1 when there is any. Run: node scripts/check-flows-imports.mjs [--json]
// This is the audit the flows port started from (PR table); kept as a guard so a later edit that
// leans on a module the memory repo does not have fails fast.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN = ["src/flows", "flows", "src/mcp/flow-tools.mjs", "src/hooks/flows-verdict.mjs", "src/hooks/flows-skill-hints.mjs", "src/memory/flow-caps.mjs", "src/memory/flow-runs.mjs", "src/memory/flow-skill-tables.mjs", "src/memory/flow-skills.mjs", "src/skill-copy", "bench/flows-evals"];
const TESTS = fs.readdirSync(path.join(ROOT, "test")).filter((f) => /^(flows-|release-flows)/.test(f)).map((f) => `test/${f}`);

const walk = (p, out = []) => {
  const abs = path.join(ROOT, p);
  if (!fs.existsSync(abs)) return out;
  if (fs.statSync(abs).isFile()) return /\.(mjs|js)$/.test(p) ? [...out, p] : out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) walk(path.join(p, e.name), out);
  return out;
};

const exportsOf = (file) => {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  const names = new Set();
  let star = false;
  for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(",")) {
    const n = part.trim().split(/\s+as\s+/).pop();
    if (n) names.add(n);
  }
  if (/^export\s+default\b/m.test(text)) names.add("default");
  if (/^export\s*\*\s*from/m.test(text)) star = true;
  return { names, star };
};

const problems = [];
for (const file of [...SCAN.flatMap((p) => walk(p)), ...TESTS]) {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  const re = /(?:import\s+(?:([\w$*\s{},]+?)\s+from\s+)?|from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;
  for (const m of text.matchAll(re)) {
    const spec = m[2];
    const target = path.normalize(path.join(path.dirname(file), spec));
    if (!fs.existsSync(path.join(ROOT, target))) {
      problems.push({ file, spec, kind: "missing", target });
      continue;
    }
    if (!/\.m?js$/.test(target) || !m[1]) continue;
    const named = /\{([^}]*)\}/.exec(m[1]);
    if (!named) continue;
    const { names, star } = exportsOf(target);
    if (star) continue;
    for (const part of named[1].split(",")) {
      const n = part.trim().split(/\s+as\s+/)[0];
      if (n && !names.has(n)) problems.push({ file, spec, kind: "no-export", name: n, target });
    }
  }
}

if (process.argv.includes("--json")) console.log(JSON.stringify(problems, null, 2));
else for (const p of problems) console.log(`${p.file}: ${p.kind} ${p.name ?? ""} <- ${p.spec}`);
console.log(`${problems.length} problem(s) in the flows import graph`);
process.exitCode = problems.length ? 1 : 0;
