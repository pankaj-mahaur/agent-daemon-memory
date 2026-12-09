#!/usr/bin/env node
// Mutation check for the work-mode guards of the flows presets (12 v16 M3): disable each part
// of the two guards in turn and run the preset x mode matrix. Every mutant must be killed (a
// test fails). Prints the kill table; exits 1 on a survivor.
//
//   user-set only : a preset acts on a session mode only when its source is "user"
//   stricter wins : the preset default, the session mode and the run's override merge to the
//                   strictest, and none of them loosens another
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
for (const rel of ["package.json", "src", "flows", "bin", "testkit", "README.md", "test/flows-modes.test.mjs", "test/work-mode.test.mjs", "test/golden/flows"]) {
  fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
  fs.cpSync(path.join(REPO, rel), path.join(ROOT, rel), { recursive: true });
}
fs.symlinkSync(path.join(REPO, "node_modules"), path.join(ROOT, "node_modules"), "junction");
process.on("exit", () => fs.rmSync(ROOT, { recursive: true, force: true }));
const MODES = path.join(ROOT, "src/flows/modes.mjs");
const CORE = path.join(ROOT, "src/work-mode-core.mjs");
const CONTEXT = path.join(ROOT, "src/flows/context.mjs");
const WM = path.join(ROOT, "src/hooks/work-mode.mjs");
const TESTS = ["test/flows-modes.test.mjs", "test/work-mode.test.mjs", "test/golden/flows"];

// [guard, file, name, from, to]
const MUTANTS = [
  // a control: the same text written back (a comment added). It must SURVIVE; if it is "killed" the tests are flaky and the table means nothing.
  ["control", MODES, "no change (must survive)", "export const isOverrideWord =", "// control\nexport const isOverrideWord ="],
  // ---- user-set only
  ["user-set only", MODES, "a detected mode is acted on", 'const acted = read && source === "user" ? known(session.modes) : [];', "const acted = read ? known(session.modes) : [];"],
  ["user-set only", MODES, "an unread session is acted on (fallback leg)", 'const acted = read && source === "user" ? known(session.modes) : [];', 'const acted = source === "user" ? known(session.modes) : [];'],
  ["user-set only", MODES, "an unknown source counts as user", 'SOURCES.includes(session?.source) ? session.source : "none"', 'SOURCES.includes(session?.source) ? session.source : "user"'],
  ["user-set only", MODES, "the suggestion is not shown for a detected mode", 'read && source === "detected" && known(session.modes).length ? known(session.modes) : null', "null"],
  ["user-set only", MODES, "the suggestion shows for a user mode too", 'read && source === "detected" && known(session.modes).length', 'read && known(session.modes).length'],
  ["user-set only", MODES, "the facts rows report a detected mode as user", 'source=${SOURCES.includes(session?.source) ? session.source : "none"}', "source=user"],
  ["user-set only", CORE, "a record with no source reads as user", 'source: r.modes.length ? r.source ?? "none" : "none"', 'source: r.modes.length ? r.source ?? "user" : "none"'],
  ["user-set only", CORE, "an unreadable record is read as readable", 'if (modeRecordState(session, { root }) === "corrupt") return { session, modes: [], source: "none", readable: false };', ""],
  ["user-set only", CONTEXT, "the facts block calls every session mode user-set", "session: readSessionMode(project, { root })", 'session: { ...readSessionMode(project, { root }), source: "user" }'],
  ["user-set only", WM, "a noticed phrase is saved as a user mode", 'writeMode(session, found, "detected", { root, now });', 'writeMode(session, found, "user", { root, now });'],
  ["user-set only", WM, "the memory_mode tool's set is saved as detected", 'writeMode(session, next, "user", { root, now });\n  return statusLine(next,', 'writeMode(session, next, "detected", { root, now });\n  return statusLine(next,'],
  ["user-set only", WM, "a noticed phrase may replace a user's mode", 'before.source !== "user"', "true"],
  ["user-set only", WM, "the tool's answer hides where the mode came from", '? " (noticed in your prompt: a suggestion until you set it)" : source === "user" ? " (set by you)" : "";', '? "" : "";'],
  // ---- stricter wins
  ["stricter wins", CORE, "paces: the strictest rank no longer filters", "modes = modes.filter((m) => !PACES.has(m) || STRICTNESS[m] === top);", ""],
  ["stricter wins", CORE, "nonstop ranks above loop", "nonstop: 1, loop: 2", "nonstop: 3, loop: 2"],
  ["stricter wins", CORE, "step-through ranks below part-by-part", '"step-through": 3', '"step-through": 1'],
  ["stricter wins", CORE, "plan-only ranks below the paces", '"plan-only": 4', '"plan-only": 1'],
  ["stricter wins", CORE, "read-only no longer drops the writers", "modes = modes.filter((m) => !WRITERS.has(m));", ""],
  ["stricter wins", CORE, "guided no longer overrides nonstop", 'modes.includes("nonstop") && (modes.includes("guided") || modes.includes("read-only"))', 'modes.includes("nonstop") && modes.includes("read-only")'],
  ["stricter wins", MODES, "the session replaces the default", "const r = strictest([...defaults, ...acted, ...ov]);", "const r = strictest(acted.length ? [...acted, ...ov] : [...defaults, ...ov]);"],
  ["stricter wins", MODES, "the default replaces the session", "const r = strictest([...defaults, ...acted, ...ov]);", "const r = strictest(defaults.length ? [...defaults, ...ov] : [...acted, ...ov]);"],
  ["stricter wins", MODES, "the override replaces everything", "const r = strictest([...defaults, ...acted, ...ov]);", "const r = strictest(ov.length ? ov : [...defaults, ...acted]);"],
  ["stricter wins", MODES, "the override is ignored", "const ov = isOverrideWord(override) ? [override] : [];", "const ov = [];"],
  ["stricter wins", MODES, "the override accepts auto", 'MODE_NAMES.includes(w) && w !== "auto"', "MODE_NAMES.includes(w)"],
  ["stricter wins", MODES, "the override is read from anywhere in the arguments", "/^\\s*mode:([A-Za-z-]{1,20})(?:\\s+|$)/", "/\\bmode:([A-Za-z-]{1,20})(?:\\s+|$)/"],
  ["stricter wins", MODES, "the second phase forgets the first's session mode", '["then", def.then]]) {', '["then", def.then]]) {\n    if (name === "then") acted.length = 0;'],
  ["stricter wins", MODES, "the dropped mode is not named in the line", "if (r.dropped.length) notes.push(", "if (false) notes.push("],
  ["stricter wins", MODES, "origin: the default is credited before the user", 'if (override.includes(mode)) return "override";\n  if (session.includes(mode)) return "session";\n  if (defaults.includes(mode)) return "default";', 'if (defaults.includes(mode)) return "default";\n  if (override.includes(mode)) return "override";\n  if (session.includes(mode)) return "session";'],
  ["stricter wins", CONTEXT, "the facts block never carries the work-mode rows", "preset && CORE_PRESETS.includes(preset) ? contextRows", "false ? contextRows"],
];

const originals = new Map([...new Set(MUTANTS.map((m) => m[1]))].map((f) => [f, fs.readFileSync(f, "utf8")]));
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
