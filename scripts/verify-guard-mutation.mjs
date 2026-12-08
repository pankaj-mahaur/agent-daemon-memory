#!/usr/bin/env node
// Mutation check for the verify guards: disable each guard rule in turn (a regex in the
// trust rule table becomes a never-matching one, a flag line is commented out, a
// write-targets case is renamed away) and run the guard tests. Every mutant must be
// killed (a test fails). Prints the kill table; exits 1 on a survivor.
//
//   node scripts/verify-guard-mutation.mjs [--json]
// It works on a copy under the temp folder: src/ is never mutated in place.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-guard-mutation-"));
for (const rel of ["package.json", "src", "test/fixtures/verify", "test/verify-trust.test.mjs", "test/verify-write-targets.test.mjs"]) fs.cpSync(path.join(REPO, rel), path.join(ROOT, rel), { recursive: true });
process.on("exit", () => fs.rmSync(ROOT, { recursive: true, force: true }));
const TRUST = path.join(ROOT, "src/verify/trust.mjs");
const WT = path.join(ROOT, "src/verify/write-targets.mjs");
const TESTS = ["test/verify-trust.test.mjs", "test/verify-write-targets.test.mjs"];

// Regex literals inside `key: [ ... ]` arrays of the LANG table, with their offsets.
function ruleRegexes(src) {
  const start = src.indexOf("const LANG = {"), end = src.indexOf("LANG.ts = LANG.js");
  const out = [];
  let lang = null;
  for (let i = start; i < end; i++) {
    const lm = /^\n {2}(\w+): \{/.exec(src.slice(i, i + 20)); if (lm) lang = lm[1];
    if (src[i] !== "/") continue;
    let k = i - 1; while (src[k] === " ") k--;
    if (src[k] !== "[" && src[k] !== ",") continue;
    const keys = [...src.slice(src.lastIndexOf("\n", i) + 1, i).matchAll(/(\w+):\s*\[/g)];
    const key = keys.at(-1)?.[1];
    let j = i + 1, cls = false;
    for (; j < end; j++) { const c = src[j]; if (c === "\\") { j++; continue; } if (c === "[") cls = true; else if (c === "]") cls = false; else if (c === "/" && !cls) break; }
    let f = j + 1; while (/[a-z]/.test(src[f])) f++;
    out.push({ start: i, end: f, text: src.slice(i, f), lang, key });
    i = f - 1;
  }
  return out;
}

function mutants() {
  const list = [];
  const t = fs.readFileSync(TRUST, "utf8");
  for (const r of ruleRegexes(t)) {
    if (r.key === "line") continue;
    list.push({ file: TRUST, name: `trust ${r.lang}.${r.key} ${r.text.slice(0, 48)}`, apply: (s) => s.slice(0, r.start) + "/(?!)/g" + s.slice(r.end) });
  }
  t.split("\n").forEach((line, n) => {
    if (/^\s*(?:else )?(?:if \([^\n]*\) )?(?:for \([^\n]*\) )?flags\.push\(/.test(line) && !/entry\.flags/.test(line)) list.push({ file: TRUST, name: `trust flag line ${n + 1}: ${line.trim().slice(0, 60)}`, apply: (s) => s.split("\n").map((l, i) => (i === n ? `// ${l}` : l)).join("\n") });
    if (/entry\.flags\.push\(flag\("snapshot/.test(line) || /e\.flags\.push\(flag\("expected-value-edited-with-source/.test(line)) list.push({ file: TRUST, name: `trustReport line ${n + 1}: ${line.trim().slice(0, 60)}`, apply: (s) => s.split("\n").map((l, i) => (i === n ? l.replace(/(?:entry|e)\.flags\.push\([^;]*\);/, "void 0;") : l)).join("\n") });
  });
  list.push({ file: TRUST, name: "trust size limit (tooBig) off", apply: (s) => s.replace("const tooBig = (s) =>", "const tooBig = (s) => false && ") });
  const w = fs.readFileSync(WT, "utf8");
  for (const m of w.matchAll(/case '([\w-]+)':/g)) list.push({ file: WT, name: `write-targets case '${m[1]}'`, apply: (s) => s.replace(m[0], `case '__${m[1]}':`) });
  const wtGuards = [
    ["64 KB cap", "if (command.length > WT_LIMITS.maxBytes)", "if (false)"],
    ["200 command cap", "if (++simpleCount > WT_LIMITS.maxCommands)", "if (false)"],
    ["nesting cap", "if (depth > 8)", "if (false)"],
    ["output flags", "const m = args[j].v == null ? null : OUTPUT_FLAG.exec(args[j].v);", "const m = null;"],
    ["BSD sed -i ''", "if (a.v === '' && /^-[a-zA-Z]*i$/.test(args[j - 1]?.v ?? '')) continue;", ""],
    ["opaque executors", "return unk('opaque executor ' + name);", "return;"],
    ["unknown by default", "if (OPAQUE.has(name) || !READONLY.has(name)) {", "if (OPAQUE.has(name)) {"],
    ["git global options", "if (v === '-C' || v === '-c' ||", "if (false && (v === '-C') || v === '-c' ||"],
    ["git read-only list", "if (GIT_READONLY.has(sc)) {", "if (true) {"],
    ["git --output", "return unk('git ' + sc + ' --output writes a file');", "return;"],
    ["dynamic paths", "if (w.v == null) return unk(why + ': dynamic path ' + w.raw);", "if (w.v == null) return;"],
    ["globs", "if (w.glob) return unk(why + ': glob ' + w.v);", ""],
    ["redirect targets", "add(tgt, 'redirect');", ""],
    ["git write default", "return unk('git ' + sc + ' may write the worktree, index or refs');", "return;"],
  ];
  for (const [name, from, to] of wtGuards) list.push({ file: WT, name: `write-targets ${name}`, apply: (s) => { if (!s.includes(from)) throw new Error(`mutant anchor missing: ${name}`); return s.replace(from, to); } });
  return list;
}

const originals = new Map([[TRUST, fs.readFileSync(TRUST, "utf8")], [WT, fs.readFileSync(WT, "utf8")]]);
const restore = () => { for (const [f, s] of originals) fs.writeFileSync(f, s); };
process.on("SIGINT", () => process.exit(130));

const testEnv = { ...process.env }; delete testEnv.NODE_TEST_CONTEXT;
const runTests = () => spawnSync(process.execPath, ["--test", ...TESTS], { cwd: ROOT, stdio: "ignore", env: testEnv }).status;
if (runTests() !== 0) { console.error("the guard tests fail before any mutation: fix them first"); process.exit(2); }
const rows = [];
try {
  for (const m of mutants()) {
    fs.writeFileSync(m.file, m.apply(originals.get(m.file)));
    const status = runTests();
    restore();
    rows.push({ mutant: m.name, killed: status !== 0 });
  }
} finally { restore(); }

const survivors = rows.filter((r) => !r.killed);
if (process.argv.includes("--json")) console.log(JSON.stringify({ total: rows.length, killed: rows.length - survivors.length, rows }, null, 2));
else {
  for (const r of rows) console.log(`${r.killed ? "killed  " : "SURVIVED"}  ${r.mutant}`);
  console.log(`\n${rows.length - survivors.length}/${rows.length} mutants killed`);
}
process.exit(survivors.length ? 1 : 0);
