#!/usr/bin/env node
// Mutation check for the work-mode guards of the flows presets (12 v16 M3): disable each part
// of the two guards in turn and run the preset x mode matrix. Every mutant must be killed (a
// test fails). Prints the kill table; exits 1 on a survivor.
//
//   user-set only : a preset acts on a session mode only when its source is "user" (a tool call's only when it tightens)
//   stricter wins : the preset default, the session mode and the run's override merge to the
//                   strictest, and none of them loosens another
//   override      : the one-word override applies only if it tightens (never commit-each, ship, nonstop)
//   real session  : a preset reads its own session's mode, and the tool refuses a write from another session
//   workspace rename and limits: older pointers and run records still read; the phrase file is size-capped
//
//   node scripts/flows-modes-mutation.mjs [--json]
// It works on a copy under the temp folder: src/ is never mutated in place.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-modes-mutation-"));
for (const rel of ["package.json", "src", "flows", "bin", "testkit", "README.md", "test/flows-modes.test.mjs", "test/work-mode.test.mjs", "test/flows-workspace-compat.test.mjs", "test/golden/flows"]) {
  fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
  fs.cpSync(path.join(REPO, rel), path.join(ROOT, rel), { recursive: true });
}
fs.symlinkSync(path.join(REPO, "node_modules"), path.join(ROOT, "node_modules"), "junction");
process.on("exit", () => fs.rmSync(ROOT, { recursive: true, force: true }));
const MODES = path.join(ROOT, "src/flows/modes.mjs");
const CORE = path.join(ROOT, "src/work-mode-core.mjs");
const CONTEXT = path.join(ROOT, "src/flows/context.mjs");
const WM = path.join(ROOT, "src/hooks/work-mode.mjs");
const CLI = path.join(ROOT, "src/flows/cli.mjs");
const RENDER = path.join(ROOT, "src/flows/render-claude.mjs");
const WORKFLOW = path.join(ROOT, "flows/workflows/_prelude.js");
const SERVER = path.join(ROOT, "src/mcp/memory-server.mjs");
const HOOKS = path.join(ROOT, "src/wrapup/hooks.mjs");
const GUARD = path.join(ROOT, "src/flows/guard.mjs");
const STATE = path.join(ROOT, "src/flows/state.mjs");
const APPLY = path.join(ROOT, "src/flows/apply.mjs");
const TESTS = ["test/flows-modes.test.mjs", "test/work-mode.test.mjs", "test/flows-workspace-compat.test.mjs", "test/golden/flows"];

// [guard, file, name, from, to]
const MUTANTS = [
  // a control: the same text written back (a comment added). It must SURVIVE; if it is "killed" the tests are flaky and the table means nothing.
  ["control", MODES, "no change (must survive)", "export const isOverrideWord =", "// control\nexport const isOverrideWord ="],
  // ---- user-set only
  ["user-set only", MODES, "a detected mode is acted on", 'const acted = source === "user" ? sessionModes : [];', 'const acted = source === "user" || source === "detected" ? sessionModes : [];'],
  ["user-set only", MODES, "an unread session is acted on (fallback leg)", "const sessionModes = read ? known(session.modes) : [];", "const sessionModes = known(session.modes);"],
  ["user-set only", MODES, "an unknown source counts as user", 'SOURCES.includes(session?.source) ? session.source : "none";\n  const known', 'SOURCES.includes(session?.source) ? session.source : "user";\n  const known'],
  ["user-set only", MODES, "a tool call's mode counts as the user's", 'const acted = source === "user" ? sessionModes : [];', 'const acted = source === "user" || source === "tool" ? sessionModes : [];'],
  ["user-set only", MODES, "a tool call's mode is taken whole (not tighten-only)", 'const tool = source === "tool" ? sessionModes.filter(isTightening) : [];', 'const tool = source === "tool" ? sessionModes : [];'],
  ["user-set only", MODES, "a tool call's loosening modes are not offered as a suggestion", 'source === "tool" ? sessionModes.filter((m) => !isTightening(m)) : [];', "[];"],
  ["user-set only", MODES, "the suggestion is not shown for a detected mode", 'const toSuggest = source === "detected" ? sessionModes :', "const toSuggest = false ? sessionModes :"],
  ["user-set only", MODES, "the facts rows report a detected mode as user", 'source=${src} read=', "source=user read="],
  ["user-set only", CORE, "a record with no source reads as user", 'source: r.modes.length ? r.source ?? "none" : "none", readable: true, scope', 'source: r.modes.length ? r.source ?? "user" : "none", readable: true, scope'],
  ["user-set only", CORE, "a corrupt record is read as readable", 'if (r.corrupt) return { session: id, modes: [], source: "none", readable: false, scope };', ""],
  ["user-set only", CORE, "an unknown mode name is no longer corrupt", "corrupt: unreadable(r) };", "corrupt: false };"],
  ["user-set only", CONTEXT, "the facts block calls every session mode user-set", "session: readSessionMode(project, { root, session }),", 'session: { ...readSessionMode(project, { root, session }), source: "user" },'],
  ["user-set only", WM, "a noticed phrase is saved as a user mode", 'writeMode(session, found, "detected", { root, now });', 'writeMode(session, found, "user", { root, now });'],
  ["user-set only", WM, "the memory_mode tool stamps its set as the user's", 'theirs ? before.source : "tool", { root, now });', '"user", { root, now });'],
  ["user-set only", WM, "the memory_mode tool stamps its set as detected", 'theirs ? before.source : "tool", { root, now });', '"detected", { root, now });'],
  ["user-set only", WM, "a noticed phrase may replace a user's mode", 'before.source !== "user"', "true"],
  ["user-set only", WM, "the tool's answer hides where the mode came from", 'source === "user" ? " (set by you)" : ""', '""'],
  // ---- stricter wins
  ["stricter wins", CORE, "paces: the strictest rank no longer filters", "modes = modes.filter((m) => !PACES.has(m) || STRICTNESS[m] === top);", ""],
  ["stricter wins", CORE, "nonstop ranks above loop", "nonstop: 1, loop: 2", "nonstop: 3, loop: 2"],
  ["stricter wins", CORE, "step-through ranks below part-by-part", '"step-through": 3', '"step-through": 1'],
  ["stricter wins", CORE, "plan-only ranks below the paces", '"plan-only": 4', '"plan-only": 1'],
  ["stricter wins", CORE, "read-only no longer drops the writers", "modes = modes.filter((m) => !WRITERS.has(m));", ""],
  ["stricter wins", CORE, "guided no longer overrides nonstop", 'modes.includes("nonstop") && (modes.includes("guided") || modes.includes("read-only"))', 'modes.includes("nonstop") && modes.includes("read-only")'],
  ["stricter wins", MODES, "the session replaces the default", "const r = strictest([...defaults, ...acted, ...tool, ...ov]);", "const r = strictest(acted.length ? [...acted, ...tool, ...ov] : [...defaults, ...tool, ...ov]);"],
  ["stricter wins", MODES, "the default replaces the session", "const r = strictest([...defaults, ...acted, ...tool, ...ov]);", "const r = strictest(defaults.length ? [...defaults, ...tool, ...ov] : [...acted, ...tool, ...ov]);"],
  ["stricter wins", MODES, "the override replaces everything", "const r = strictest([...defaults, ...acted, ...tool, ...ov]);", "const r = strictest(ov.length ? ov : [...defaults, ...acted, ...tool]);"],
  ["stricter wins", MODES, "the second phase forgets the first's session mode", '["then", def.then]]) {', '["then", def.then]]) {\n    if (name === "then") acted.length = 0;'],
  ["stricter wins", MODES, "origin: the default is credited before the user", 'if (override.includes(mode)) return "override";\n  if (session.includes(mode)) return "session";', 'if (defaults.includes(mode)) return "default";\n  if (override.includes(mode)) return "override";\n  if (session.includes(mode)) return "session";'],
  ["stricter wins", MODES, "the dropped note is not said", "if (da.length || db.length) {", "if (false) {"],
  ["stricter wins", MODES, "the dropped note is merged across phases (not per phase)", "phases.push({ name, modes: r.modes, label: label(r.modes), dropped: r.dropped });", "phases.push({ name, modes: r.modes, label: label(r.modes), dropped });"],
  ["stricter wins", MODES, "the dropped note ignores the gate", "const [x, y] = r.gate ?", "const [x, y] = false ?"],
  ["stricter wins", WORKFLOW, "workflow arg: read-only no longer drops the writers", "if (m.includes('read-only')) m = m.filter((x) => !FLOWS.modeWriters.includes(x))", ""],
  ["stricter wins", WORKFLOW, "workflow arg: the strictest pace no longer filters", "FLOWS.modeRank[x] === top))", "true))"],
  ["stricter wins", WORKFLOW, "workflow arg: guided and read-only no longer drop nonstop", "if (m.includes('nonstop') && (m.includes('guided') || m.includes('read-only'))) m = m.filter((x) => x !== 'nonstop')", ""],
  // ---- override tightens only
  ["override tightens only", CORE, "an override may name ship", '"guided", "part-by-part", "step-through"]);', '"guided", "part-by-part", "step-through", "ship"]);'],
  ["override tightens only", CORE, "an override may name commit-each", '"guided", "part-by-part", "step-through"]);', '"guided", "part-by-part", "step-through", "commit-each"]);'],
  ["override tightens only", CORE, "an override may name nonstop", '"guided", "part-by-part", "step-through"]);', '"guided", "part-by-part", "step-through", "nonstop"]);'],
  ["override tightens only", CORE, "an override may name loop", '"guided", "part-by-part", "step-through"]);', '"guided", "part-by-part", "step-through", "loop"]);'],
  ["override tightens only", MODES, "any real mode is an override", "typeof w === \"string\" && isTightening(w);", "typeof w === \"string\" && MODE_NAMES.includes(w);"],
  ["override tightens only", MODES, "the override is ignored", "const ov = isOverrideWord(override) ? [override] : [];", "const ov = [];"],
  ["override tightens only", MODES, "a refused word is not said", 'if (r.overrideIgnored === "not-tightening") notes.push(', "if (false) notes.push("],
  ["override tightens only", MODES, "the override is read from anywhere in the arguments", "/^\\s*mode:([A-Za-z-]{1,20})(?:\\s+|$)/", "/\\bmode:([A-Za-z-]{1,20})(?:\\s+|$)/"],
  ["override tightens only", MODES, "the override row is not in the facts block", "if (override) rows.push(", "if (false) rows.push("],
  ["override tightens only", CONTEXT, "the facts block drops the override", "session: readSessionMode(project, { root, session }), override })", "session: readSessionMode(project, { root, session }), override: null })"],
  ["override tightens only", CLI, "the CLI ignores --override", 'override = /^[A-Za-z][A-Za-z-]{0,19}$/.test(v) ? v.toLowerCase() : "invalid";', "override = null;"],
  ["override tightens only", CLI, "the CLI takes an odd word as a real one", ': "invalid";', ': "plan-only";'],
  // ---- the session is the real one
  ["real session", CORE, "the session id is ignored (newest in the folder)", 'const exact = typeof session === "string" && session !== "";', "const exact = false;"],
  ["real session", CORE, "a session with no record falls back to the folder", "const id = exact ? session : currentSession(cwd, { root });", "const id = (exact && fs.existsSync(fileOf(session, root))) ? session : currentSession(cwd, { root });"],
  ["real session", CLI, "the CLI ignores --session", "session = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(v) ? v : null;", "session = null;"],
  ["real session", CLI, "an unfilled placeholder is taken as an id", "session = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(v) ? v : null;", "session = v;"],
  ["real session", RENDER, "the facts command carries no session id", '--session "\\${CLAUDE_SESSION_ID}" --preset ${preset}` : ""}\\``;', '--preset ${preset}` : ""}\\``;'],
  ["real session", WM, "the tool writes from a non-current session", "if (caller && current && caller !== current) return", "if (false) return"],
  ["real session", WM, "the tool ignores its caller's session", "const session = caller || current;", "const session = current;"],
  ["real session", SERVER, "the memory server doesn't pass its session id", "session: process.env.CLAUDE_CODE_SESSION_ID || process.env.AD_SESSION_ID || null", "session: null"],
  ["real session", HOOKS, "the wrap-up reads the mode from a path of its own", "readJson(fileOf(session, root))", 'readJson(path.join(root, "state", "work-modes", "x.json"))'],
  // ---- workspace migration, limits
  ["workspace rename", GUARD, "an older pointer (mode) is refused", 'raw.workspace === undefined && raw.mode !== undefined ? { ...raw, workspace: raw.mode } : raw', "raw"],
  ["workspace rename", GUARD, "the new key no longer wins", "o?.workspace ?? o?.mode", "o?.mode ?? o?.workspace"],
  ["workspace rename", STATE, "an older run record (mode) is not read", "if (run && run.workspace === undefined && workspaceOf(run) !== undefined) run.workspace = workspaceOf(run);", ""],
  ["workspace rename", STATE, "--mode on init is accepted", 'if (args.includes("--mode")) fail(', 'if (false) fail('],
  ["workspace rename", APPLY, "apply reads the old key", 'if (run.workspace !== "critique" && fs.existsSync(run.W)) {', 'if (run.mode !== "critique" && fs.existsSync(run.W)) {'],
  ["limits", WM, "the phrase file has no size cap", "if (fs.statSync(f).size > MAX_PHRASES_BYTES) return [];", ""],
  ["limits", WM, "the phrase file cap is off by one", "fs.statSync(f).size > MAX_PHRASES_BYTES", "fs.statSync(f).size >= MAX_PHRASES_BYTES"],
];

const originals = new Map([...new Set(MUTANTS.map((m) => m[1]))].map((f) => [f, fs.readFileSync(f, "utf8")]));
if (process.argv.includes("--check")) {
  const missing = MUTANTS.filter(([, file, , from]) => originals.get(file).split(from).length !== 2).map((m) => m[2]);
  console.log(missing.length ? `anchors missing or not unique: ${missing.join("; ")}` : `${MUTANTS.length} anchors found`);
  process.exit(missing.length ? 1 : 0);
}
const restore = () => {
  for (const [f, s] of originals) fs.writeFileSync(f, s);
};
process.on("SIGINT", () => process.exit(130));
const env = { ...process.env, AD_SKIP_CLAUDE_CLI: "1" };
delete env.NODE_TEST_CONTEXT;
const runTests = () => spawnSync(process.execPath, ["--test", "--test-force-exit", ...TESTS], { cwd: ROOT, stdio: "ignore", env }).status;
if (runTests() !== 0) {
  const r = spawnSync(process.execPath, ["--test", "--test-force-exit", ...TESTS], { cwd: ROOT, encoding: "utf8", env });
  console.error(`${(r.stdout + r.stderr).split("\n").filter((l) => /^(?:✖|\s+(?:Error|AssertionError)|.*Cannot find)/.test(l)).slice(0, 12).join("\n")}\nthe mode tests fail before any mutation: fix them first`);
  process.exit(2);
}
const rows = [];
try {
  for (const [guard, file, name, from, to] of MUTANTS) {
    const src = originals.get(file);
    if (!src.includes(from)) throw new Error(`mutant anchor missing: ${name}`);
    fs.writeFileSync(file, src.replace(from, to));
    const status = runTests();
    restore();
    rows.push({ guard, mutant: `${path.basename(file)}: ${name}`, killed: status !== 0 });
  }
} finally {
  restore();
}
const control = rows.find((r) => r.guard === "control");
if (control?.killed) {
  console.error("the control mutant was killed: the tests are not stable, so the kill table can't be trusted");
  process.exit(2);
}
const real = rows.filter((r) => r.guard !== "control");
const survivors = real.filter((r) => !r.killed);
if (process.argv.includes("--json")) console.log(JSON.stringify({ total: real.length, killed: real.length - survivors.length, controlSurvived: !control?.killed, rows }, null, 2));
else {
  for (const g of [...new Set(rows.map((r) => r.guard))]) {
    console.log(`\n${g}`);
    for (const r of rows.filter((x) => x.guard === g)) console.log(`  ${r.killed ? "killed  " : "SURVIVED"}  ${r.mutant}`);
  }
  console.log(`\n${real.length - survivors.length}/${real.length} mutants killed (the control survived)`);
}
process.exit(survivors.length ? 1 : 0);
