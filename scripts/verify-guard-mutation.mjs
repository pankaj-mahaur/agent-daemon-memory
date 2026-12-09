#!/usr/bin/env node
// Mutation check for the verify guards: disable each guard rule in turn (a regex in the
// trust rule table becomes a never-matching one, a flag line is commented out, a
// write-targets case is renamed away) and run the guard tests. Every mutant must be
// killed (a test fails). Prints the kill table; exits 1 on a survivor.
//
//   node scripts/verify-guard-mutation.mjs [--json] [--hook]
// --hook: the trust guard hook's own conditions (guard.mjs, recorder.mjs, the dispatcher)
// against test/verify-guard.test.mjs instead of the rule tables.
// It works on a copy under the temp folder: src/ is never mutated in place.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-guard-mutation-"));
for (const rel of ["package.json", "src", "test/fixtures/verify", "test/verify-trust.test.mjs", "test/verify-write-targets.test.mjs", "test/verify-guard.test.mjs", "bin", "testkit"]) fs.cpSync(path.join(REPO, rel), path.join(ROOT, rel), { recursive: true });
process.on("exit", () => fs.rmSync(ROOT, { recursive: true, force: true }));
const TRUST = path.join(ROOT, "src/verify/trust.mjs");
const WT = path.join(ROOT, "src/verify/write-targets.mjs");
const HOOK = process.argv.includes("--hook");
const GUARD = path.join(ROOT, "src/verify/guard.mjs");
const REC = path.join(ROOT, "src/verify/recorder.mjs");
const DISPATCH = path.join(ROOT, "src/hooks/dispatch.mjs");
const ROUTES = path.join(ROOT, "src/hooks/routes.mjs");
const SETTINGS = path.join(ROOT, "src/verify/settings.mjs");
const STATE = path.join(ROOT, "src/verify/state.mjs");
const CLI = path.join(ROOT, "src/verify/cli.mjs");
const SKILLS = path.join(ROOT, "src/memory-install/command-skills.mjs");
const TESTS = HOOK ? ["test/verify-guard.test.mjs"] : ["test/verify-trust.test.mjs", "test/verify-write-targets.test.mjs"];

// Each guard condition disabled in turn: [file, name, from, to].
const HOOK_MUTANTS = [
  [GUARD, "edit tools matched", "if (EDIT_TOOLS.test(name))", "if (false)"],
  [GUARD, "apply_patch matched", 'if (name === "apply_patch" || name === "ApplyPatch") return "patch";', ""],
  [GUARD, "shell writes matched", 'return patchText(input) ? "patch" : shell ? "shell" : null;', 'return patchText(input) ? "patch" : null;'],
  [DISPATCH, "plugin copy: no shell", "cwd: projectDir(input, host), shell: false, skip", "cwd: projectDir(input, host), shell: true, skip"],
  [GUARD, "opt-out verify.guard=off", 'const off = verifySetting("guard", { env }) === "off";', "const off = false;"],
  [GUARD, "active run required", "  if (!run) return null;\n", "  if (!run) run = {};\n  dir ??= dirs[0];\n"],
  [GUARD, "plugin skip (D21)", "if (skip && (await skip())) return null;", ""],
  [GUARD, "once per file", "if (st.files?.[key]) return false;", ""],
  [GUARD, "nonstop records", 'const nonstop = String(env.AD_VERIFY_MODE ?? "").toLowerCase() === "nonstop";', "const nonstop = false;"],
  [GUARD, "ask only where it shows", "caps.ask && caps.askModes.has(input?.permission_mode)", "true"],
  [GUARD, "recorded in the summary", "for (const h of fresh) recordInSummary(run, describe(h));", ""],
  [GUARD, "never deny", 'permissionDecision: "ask"', 'permissionDecision: "deny"'],
  [GUARD, "test files only", "if (!lang || !T.isTestFile(change.file, change.new ?? \"\")) return [];", "if (!lang) return [];"],
  [GUARD, "deleted test file", 'if (change.deleted) return [{ kind: "test-file-deleted"', 'if (false) return [{ kind: "test-file-deleted"'],
  [GUARD, "shell write flag", 'if (change.shell) return [{ kind: "shell-write"', 'if (false) return [{ kind: "shell-write"'],
  [GUARD, "unknown shell writers", "if (wt.unknown) for", "if (false) for"],
  [GUARD, "trust detect", "return T.detect(change.old ?? \"\", change.new ?? \"\", lang).flags;", "return [];"],
  [GUARD, "MultiEdit edits", 'name === "MultiEdit" ? (Array.isArray(ti.edits) ? ti.edits : []) : [ti]', "[ti]"],
  [GUARD, "Windows case fold", ".replace(/\\\\/g, \"/\").toLowerCase()", ".replace(/\\\\/g, \"/\")"],
  [GUARD, "patch deletes", 'if (p.op === "delete") out.push({ file: absOf(p.file, cwd), deleted: true });', ""],
  [GUARD, "patch + lines", 'if (line.startsWith("+")) cur.new.push(line.slice(1));', ""],
  [GUARD, "session required", "if (!session) return null;", ""],
  [REC, "recorder opt-in", 'if (verifySetting("recorder", { env }) !== "on") return null;', ""],
  [REC, "test-runner pre-filter", "const m = TEST_RUNNER.exec(cmd);", "const m = { index: 0, 0: '' };"],
  [DISPATCH, "setup route runs the guard", "if (G.guardApplies(input)) {", "if (false) {"],
  [DISPATCH, "plugin route: guard only", 'if (event === "tool.before" && plugin) return pluginGuardMain();', ""],
  [DISPATCH, "plugin route: skip check", "skip: () => pluginSkips(G.GUARD_STEP, host)", "skip: null"],
  [DISPATCH, "recorder wired", "if (R.isTestRun(input) && !(await pluginSkips(R.RECORDER_STEP, host)))", "if (false)"],
  // Review round (#42): who stands aside, who may turn it off, nonstop, moves, forgery, quoting.
  [ROUTES, "credit only own entries", "const own = (info) => !opts.ownOnly ||", "const own = (info) => true ||"],
  [DISPATCH, "plugin asks for own-only crediting", "{ ownOnly: OWN_ONLY_STEPS.includes(step) }", "{}"],
  [SETTINGS, "agent can't turn the guard off", '(env.AD_TOOL_SHELL === "1" || !interactive)', "false"],
  [SETTINGS, "agent shell refused even with a TTY", 'env.AD_TOOL_SHELL === "1" ||', ""],
  [GUARD, "off during a run: notice", "  if (off) {\n", "  if (off) return null;\n  if (false) {\n"],
  [GUARD, "a run's --mode can't loosen", 'const nonstop = String(env.AD_VERIFY_MODE', 'const nonstop = run.mode === "nonstop" || String(env.AD_VERIFY_MODE'],
  [GUARD, "nonstop still tells the user", "    for (const h of fresh) recordInSummary(run, describe(h));\n", "    for (const h of fresh) recordInSummary(run, describe(h));\n    if (nonstop) return null;\n"],
  [GUARD, "move away = deleted", "if (p.moveTo) out.push(", "if (false) out.push("],
  [GUARD, "move to a test path is fine", "if (change.movedTo && T.isTestFile(change.movedTo", "if (false && T.isTestFile(change.movedTo"],
  [GUARD, "CRLF patches", "String(text).split(/\\r?\\n/)", 'String(text).split("\\n")'],
  [GUARD, "path: control characters stripped", 'String(p).replace(/[', 'String(p).replace(/(?!)[', ],
  [GUARD, "path: capped", ".slice(0, 160));", ".slice(0, 100000));"],
  [GUARD, "path: JSON-quoted", "export const showPath = (p) => JSON.stringify(", "export const showPath = (p) => ("],
  [STATE, "run state names this session and folder", "if (v?.sessionId !== String(sessionId) || v?.cwd !== canon(cwd)) return null;", ""],
  [STATE, "binding expires", "now - v.at > BIND_TTL_MS ||", ""],
  [CLI, "run takes the bound session", "?? bound ??", "??"],
  [CLI, "an unfilled session falls back", '!v.includes("${")', "true"],
  [DISPATCH, "hook binds the session at run start", ".bindSession(projectDir(input, host) || input.cwd, input.session_id);", ";"],
  [SKILLS, "rendered command carries the session", 'host === "claude-code" && command === "verify-run" ? SESSION_ARG : ""', '""'],
  [REC, "chained commands not recorded", "!CHAINED.test(cmd.slice(", "true || !CHAINED.test(cmd.slice("],

];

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
  if (HOOK) {
    for (const [file, name, from, to] of HOOK_MUTANTS) list.push({ file, name: `${path.basename(file)}: ${name}`, apply: (s) => { if (!s.includes(from)) throw new Error(`mutant anchor missing: ${name}`); return s.replace(from, to); } });
    return list;
  }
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

const originals = new Map([TRUST, WT, GUARD, REC, DISPATCH, ROUTES, SETTINGS, STATE, CLI, SKILLS].map((f) => [f, fs.readFileSync(f, "utf8")]));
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
