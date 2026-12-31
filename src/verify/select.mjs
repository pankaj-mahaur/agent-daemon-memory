// Diff + detected stacks -> the techniques to run, each with a reason and an
// estimated cost. Table-driven: one row per technique says which stack it fits,
// when it applies, what it costs and how it is started (argv, never a shell line).
//
//   selectTechniques(detection, { budget })  ->  { techniques, skipped, nothing, notes, budget, unchecked, untested }

import fs from "node:fs";
import path from "node:path";
import { isCodePath, isJsTestFile, isPyTestFile, isGoTestFile, isRustTestFile, isJvmTestFile } from "./detect.mjs";
import { uncheckedAreas, untestedCode } from "./unchecked.mjs";

export const BUDGETS = Object.freeze({
  agent: { seconds: 60, label: "60 s" },
  full: { seconds: 300, label: "5 min" },
});
export const BUDGET_SKIP = (b) => `skipped (budget: ${BUDGETS[b].label} — run verify-run for the full plan)`;

const DOC_RE = /\.(md|mdx|markdown|rst|txt|adoc)$|(^|\/)(docs?|documentation)\/|(^|\/)(LICENSE|NOTICE|AUTHORS|CHANGELOG|CODEOWNERS)(\.[a-z]+)?$|\.(png|jpe?g|gif|svg|webp|ico)$/i;

/** docs, code, test or other, for one changed path. */
export function classifyPath(f) {
  if (isJsTestFile(f) || isPyTestFile(f) || isGoTestFile(f) || isRustTestFile(f) || isJvmTestFile(f)) return "test";
  if (isCodePath(f)) return "code";
  if (DOC_RE.test(f)) return "docs";
  return "other";
}

const runScript = (stack, name) => ({ tool: stack.manager === "npm" ? "npm" : stack.manager, args: ["run", name, ...(stack.manager === "npm" ? ["--silent"] : [])] });
// Changed files inside the stack, relative to it, that still exist. As argv they are "./x":
// a file named like a flag ("--require=evil.js") is then never read as an option.
const inStack = (stack, changed, pred) =>
  (changed ?? [])
    .filter((f) => (stack.dir === "." || f.startsWith(`${stack.dir}/`)) && pred(f))
    .map((f) => (stack.dir === "." ? f : f.slice(stack.dir.length + 1)))
    .filter((f) => stack.abs == null || fs.existsSync(path.join(stack.abs, f)));
const asArg = (f) => `./${f}`;

// priority: lower runs first and wins the budget. estimate/timeBox in seconds.
export const TECHNIQUES = [
  {
    id: "syntax",
    title: "Syntax check of changed files",
    stack: "js",
    priority: 0,
    estimate: 2,
    timeBox: { agent: 15, full: 30 },
    applies: (s, changed) => inStack(s, changed, (f) => /\.(c|m)?js$/.test(f)).length > 0,
    reason: () => "changed JavaScript files parse",
    commands: (s, changed) => inStack(s, changed, (f) => /\.(c|m)?js$/.test(f)).slice(0, 20).map((f) => ({ tool: "node", args: ["--check", asArg(f)] })),
  },
  {
    id: "syntax",
    title: "Syntax check of changed files",
    stack: "python",
    priority: 0,
    estimate: 3,
    timeBox: { agent: 15, full: 30 },
    applies: (s, changed) => inStack(s, changed, (f) => f.endsWith(".py")).length > 0,
    reason: () => "changed Python files compile",
    commands: (s, changed) => [{ tool: "python", args: ["-m", "py_compile", ...inStack(s, changed, (f) => f.endsWith(".py")).slice(0, 50).map(asArg)] }],
  },
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "js",
    priority: 1,
    estimate: 30,
    timeBox: { agent: 45, full: 240 },
    applies: (s) => s.hasTests,
    reason: (s) => (s.scripts.test ? `the repo's own test script (${s.runner ?? "runner unknown"})` : `${s.runner ?? "test"} files found`),
    commands: (s) => {
      if (s.scripts.test) return [{ tool: s.manager === "npm" ? "npm" : s.manager, args: ["test"], runner: s.runner }];
      if (s.runner === "node:test") return [{ tool: "node", args: ["--test"], runner: s.runner }];
      if (s.runner === "vitest") return [{ tool: "node", args: ["node_modules/vitest/vitest.mjs", "run"], requires: "node_modules/vitest/vitest.mjs", runner: s.runner }];
      if (s.runner === "jest") return [{ tool: "node", args: ["node_modules/jest/bin/jest.js"], requires: "node_modules/jest/bin/jest.js", runner: s.runner }];
      return [{ tool: "node", args: ["--test"], runner: "node:test" }];
    },
  },
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "python",
    priority: 1,
    estimate: 30,
    timeBox: { agent: 45, full: 240 },
    applies: (s) => s.hasTests,
    reason: (s) => `${s.runner} test files found`,
    commands: (s) => (s.runner === "pytest" ? [{ tool: "python", args: ["-m", "pytest", "-q"], probe: ["-m", "pytest", "--version"], runner: "pytest" }] : [{ tool: "python", args: ["-m", "unittest", "discover"], runner: "unittest" }]),
  },
  {
    id: "typecheck",
    title: "Type check",
    stack: "js",
    priority: 2,
    estimate: 20,
    timeBox: { agent: 40, full: 120 },
    applies: (s) => !!s.scripts.typecheck || s.typescript,
    reason: (s) => (s.scripts.typecheck ? `the repo's "${s.scripts.typecheck}" script` : "tsconfig.json present"),
    commands: (s) => (s.scripts.typecheck ? [runScript(s, s.scripts.typecheck)] : [{ tool: "node", args: ["node_modules/typescript/bin/tsc", "--noEmit"], requires: "node_modules/typescript/bin/tsc" }]),
  },
  {
    id: "lint",
    title: "Lint",
    stack: "js",
    priority: 3,
    estimate: 15,
    timeBox: { agent: 30, full: 120 },
    applies: (s) => !!s.scripts.lint,
    reason: () => `the repo's "lint" script`,
    commands: (s) => [runScript(s, "lint")],
  },
  {
    id: "build",
    title: "Build",
    stack: "js",
    priority: 4,
    estimate: 60,
    timeBox: { agent: 60, full: 180 },
    applies: (s) => !!s.scripts.build,
    reason: () => `the repo's "build" script`,
    commands: (s) => [runScript(s, "build")],
  },
];

// Go, Rust, Java/Kotlin. Scoped by the diff where the project has parts (Cargo crates,
// Maven modules, Gradle subprojects); Go modules are separate stacks already.
const crateArgs = (s) => (s.crates ? s.crates.flatMap((c) => ["-p", c]) : []);
const scopeNote = (s) => (s.crates ? `crates ${s.crates.join(", ")} (touched by the diff)` : s.subs ? `${s.kind === "maven" ? "modules" : "subprojects"} ${s.subs.join(", ")} (touched by the diff)` : "");
// Gradle toolchain auto-provisioning would download a JDK the build asks for: off.
export const NO_GRADLE_JDK_DOWNLOAD = "-Porg.gradle.java.installations.auto-download=false";
const gradleTasks = (s, ...names) => (s.subs ? s.subs.flatMap((p) => names.map((n) => `:${p}:${n}`)) : names);
const withScope = (what) => (s) => `${what}${scopeNote(s) ? `, ${scopeNote(s)}` : ""}`;

TECHNIQUES.push(
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "go",
    priority: 1,
    estimate: 40,
    timeBox: { agent: 45, full: 240 },
    applies: (s) => s.hasTests,
    reason: () => "Go test files found (go test ./...)",
    commands: () => [{ tool: "go", args: ["test", "-json", "./..."], runner: "go" }],
  },
  {
    id: "static",
    title: "Static analysis (go vet)",
    stack: "go",
    priority: 2,
    estimate: 20,
    timeBox: { agent: 40, full: 120 },
    applies: () => true,
    reason: () => "go vet is part of the Go toolchain",
    commands: () => [{ tool: "go", args: ["vet", "./..."] }],
  },
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "rust",
    priority: 1,
    estimate: 60,
    timeBox: { agent: 55, full: 240 },
    applies: (s) => s.hasTests,
    reason: withScope("Rust tests found (cargo test)"),
    commands: (s) => [{ tool: "cargo", args: ["test", ...crateArgs(s)], runner: "cargo" }],
  },
  {
    id: "static",
    title: "Static analysis (cargo clippy)",
    stack: "rust",
    priority: 2,
    estimate: 40,
    timeBox: { agent: 50, full: 180 },
    applies: () => true,
    reason: withScope("clippy, when it is installed"),
    commands: (s) => [{ tool: "cargo", args: ["clippy", ...crateArgs(s)], probe: ["clippy", "--version"] }],
  },
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "maven",
    priority: 1,
    estimate: 60,
    timeBox: { agent: 55, full: 240 },
    applies: (s) => s.hasTests,
    reason: withScope("JVM test sources found (mvn -q test)"),
    commands: (s) => [{ tool: "mvn", args: ["-q", "test", ...(s.subs ? ["-pl", s.subs.join(","), "-am"] : [])], runner: "maven", reports: "maven" }],
  },
  {
    id: "unit-tests",
    title: "Unit tests",
    stack: "gradle",
    priority: 1,
    estimate: 60,
    timeBox: { agent: 55, full: 240 },
    applies: (s) => s.hasTests,
    reason: withScope("JVM test sources found (gradle test)"),
    // cleanTest: an up-to-date test task reruns nothing and would leave no counts.
    commands: (s) => [{ tool: s.wrapper ? "./gradlew" : "gradle", wrapper: s.wrapper ? "gradle" : undefined, args: [...gradleTasks(s, "cleanTest", "test"), "--no-daemon", NO_GRADLE_JDK_DOWNLOAD], runner: "gradle", reports: "gradle" }],
  }
);

/**
 * @param {ReturnType<import("./detect.mjs").detectProject>} detection
 * @param {{budget?: "agent"|"full"}} [opts]
 */
export function selectTechniques(detection, { budget = "agent" } = {}) {
  if (!BUDGETS[budget]) throw new Error(`unknown budget "${budget}" (agent, full)`);
  const changed = detection.changed;
  const kinds = changed ? changed.map(classifyPath) : null;
  const out = { budget, techniques: [], skipped: [], nothing: null, notes: [], noTests: [], unchecked: uncheckedAreas(changed), untested: untestedCode(detection) };
  for (const s of detection.untouched ?? []) out.skipped.push({ id: "*", stack: s.dir, reason: "package not touched by the diff" });

  if (changed && changed.length === 0) out.notes.push("no diff against HEAD: verifying the whole project");
  if (changed && changed.length && kinds.every((k) => k === "docs")) {
    out.nothing = "a docs-only change";
    return out;
  }
  if (!detection.stacks.length) {
    out.nothing = detection.unsupported.length ? `an unsupported stack (${detection.unsupported.join(", ")})` : "no supported project found (JavaScript/TypeScript, Python, Go, Rust, Java/Kotlin)";
    return out;
  }
  // Tiny: only docs and dotfiles (.editorconfig, .gitignore …). Data, styles, snapshots or
  // fixtures inside a project can change what its tests see, so those run the tests.
  if (changed && changed.length && changed.every((f, i) => kinds[i] === "docs" || (kinds[i] === "other" && /^\./.test(path.posix.basename(f))))) {
    out.nothing = "a tiny change with no code files";
    return out;
  }
  if (detection.unsupported.length) out.notes.push(`not verified here: ${detection.unsupported.join(", ")} (unsupported stack)`);

  const all = [];
  for (const s0 of detection.stacks) {
    const s = { ...s0, abs: s0.dir === "." ? detection.root : path.join(detection.root, s0.dir) };
    if (!s.hasTests) out.noTests.push(s.dir);
    for (const t of TECHNIQUES) {
      if (t.stack !== s.kind) continue;
      if (!t.applies(s, changed)) {
        if (t.id === "unit-tests") out.skipped.push({ id: t.id, stack: s.dir, reason: "no tests found" });
        continue;
      }
      all.push({
        id: t.id,
        title: t.title,
        stack: s.dir,
        kind: s.kind,
        cwd: s.dir === "." ? detection.root : path.join(detection.root, s.dir),
        priority: t.priority,
        reason: (detection.monorepo && s.dir !== "." ? `${s.name}: touched by the diff; ` : "") + t.reason(s),
        estimate: t.estimate,
        timeBox: Math.min(t.timeBox[budget], BUDGETS[budget].seconds),
        commands: t.commands(s, changed),
      });
    }
  }
  all.sort((a, b) => a.priority - b.priority);
  let spent = 0;
  for (const t of all) {
    if (spent + t.estimate > BUDGETS[budget].seconds) out.skipped.push({ id: t.id, stack: t.stack, reason: BUDGET_SKIP(budget), budget: true });
    else {
      spent += t.estimate;
      out.techniques.push(t);
    }
  }
  out.estimate = spent;
  return out;
}
