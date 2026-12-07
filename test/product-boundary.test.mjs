// The product boundary (memory split, stage A2): this package holds memory code only.
// Every file under src/ and bin/ imports node built-ins, the three runtime
// dependencies, or a relative path inside the repo; none names ad's own modules.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEPS = new Set(["jsonc-parser", "smol-toml", "better-sqlite3"]);

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (/\.(?:mjs|js|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

const SOURCES = [...files(path.join(ROOT, "src")), ...files(path.join(ROOT, "bin"))];
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");

// Static imports, re-exports, dynamic import() and require() with a literal specifier.
const SPEC_RE = /(?:^[ \t]*import\s*(?:[\w*{}\s,$]+?\s*from\s*)?|^[ \t]*export\s*[\w*{}\s,$]+?\s*from\s*|(?<![\w.$])import\(\s*|(?<![\w.$])require\(\s*)(["'])([^"'\n]+)\1/gm;

test("every module imports only node:*, its dependencies, or a path inside the repo", () => {
  assert.ok(SOURCES.length > 50, "found the sources");
  const bad = [];
  for (const f of SOURCES) {
    const text = fs.readFileSync(f, "utf8");
    for (const m of text.matchAll(SPEC_RE)) {
      const spec = m[2];
      if (spec.startsWith("node:") || DEPS.has(spec)) continue;
      if (spec.startsWith("./") || spec.startsWith("../")) {
        const target = path.resolve(path.dirname(f), spec);
        if (!target.startsWith(ROOT + path.sep) || /[\\/]node_modules[\\/]/.test(target)) bad.push(`${rel(f)}: ${spec} (outside the repo)`);
        else if (!fs.existsSync(target)) bad.push(`${rel(f)}: ${spec} (missing)`);
        continue;
      }
      bad.push(`${rel(f)}: ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

// A computed specifier hides what is loaded from the check above: each one is listed here,
// with what it loads (the launcher runs this package's installed copy; the CLI starts its
// own MCP server). A new one fails until it is reviewed and added.
const COMPUTED_IMPORTS = {
  "src/memory/launch/run.mjs": 4, // the installed copy's hook, guard hook, job and CLI
  "src/memory-install/cli.mjs": 1, // ../mcp/memory-server.mjs
};

test("computed import() and require() specifiers are only the reviewed ones", () => {
  const found = {};
  for (const f of SOURCES) {
    const code = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const n = [...code.matchAll(/(?<![\w.$])(?:import|require)\(\s*(?!["'])/g)].length;
    if (n) found[rel(f)] = n;
  }
  assert.deepEqual(found, COMPUTED_IMPORTS);
});

// ad's own modules and its home variable: never named here. self-protect is split later
// (ad's entry files and verbs get injected, design "Split"); until then they name cli-full to
// protect ad's files when both are installed.
const FORBIDDEN = [
  [/cli-full/, ["src/hooks/self-protect.mjs", "src/hooks/self-protect-words.mjs"]],
  [/route-map/, []],
  [/(?:^|["'`/.\s(])(?:src\/)?skills\/(?:library|proposal|publish)\b|["'](?:\.\.?\/)+skills\//, []],
  [/AGENT_DAEMON_HOME/, []],
  [/engine-session-end|["'](?:\.\.?\/)+(?:engine|harness)\//, []],
];

test("no module names ad's CLI, routing map, skill library, home variable or engine", () => {
  const bad = [];
  for (const f of SOURCES) {
    const text = fs.readFileSync(f, "utf8");
    for (const [re, allow] of FORBIDDEN) if (re.test(text) && !allow.includes(rel(f))) bad.push(`${rel(f)}: ${re}`);
  }
  assert.deepEqual(bad, []);
});
