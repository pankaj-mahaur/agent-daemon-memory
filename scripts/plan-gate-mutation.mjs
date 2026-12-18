#!/usr/bin/env node
// Mutation check for the plan gate's decisions (packs-2 PL3): each mutant of src/packs/plan/gate.mjs (one rule flipped) must be caught by
// the fixed cases below. A mutant that passes every case means the cases (and test/plan-*.test.mjs) do not pin that rule. Pure: the cases
// call decideWrite, decideStop, crossing and gateLevel only; nothing is read from or written to any root.
//   node scripts/plan-gate-mutation.mjs [--json]     exit 0: every mutant killed; 1: a mutant survived; 2: a mutation no longer applies
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "packs", "plan", "gate.mjs");

export const MUTATIONS = Object.freeze([
  ["once per session (nudge)", "if (why && !gate.nudged && !snoozed)", "if (why && !snoozed)"],
  ["snooze silences the nudge", "if (why && !gate.nudged && !snoozed)", "if (why && !gate.nudged)"],
  ["drift once", "if (off && !gate.drift && !snoozed)", "if (off && !snoozed)"],
  ["ask once", 'if (level === "hard" && !gate.asked)', 'if (level === "hard")'],
  ["ask only when hard", 'if (level === "hard" && !gate.asked)', 'if (level !== "off" && !gate.asked)'],
  ["never block inside stop_hook_active", "approved || stopHookActive || gate.blocked", "approved || gate.blocked"],
  ["block once", "approved || stopHookActive || gate.blocked", "approved || stopHookActive"],
  ["no block outside hard", 'if (level !== "hard" || approved', 'if (level === "off" || approved'],
  ["an approved plan never blocks", 'level !== "hard" || approved || stopHookActive', 'level !== "hard" || stopHookActive'],
  ["file threshold", "counted.length >= THRESHOLDS.files", "counted.length > THRESHOLDS.files"],
  ["exempt paths do not count", "const counted = paths.filter((p) => !isExempt(p));", "const counted = paths;"],
  ["warn never asks", 'if (setting === "warn") return "warn";', 'if (setting === "warn") return "hard";'],
  ["ignored counts once", "!hasPlan && gate.countedAs === null && (gate.nudged || gate.asked)", "!hasPlan && (gate.nudged || gate.asked)"],
  ["a later plan turns a count into a reset", "if (hasPlan && gate.countedAs !== \"reset\")", "if (hasPlan && gate.countedAs === null)"],
  ["an ignored ask counts", "(gate.nudged || gate.asked)", "(gate.nudged)"],
  ["no base keeps the record", "if (!cur) return { gate: g, reset: false };", "if (!cur) return { gate: { ...g, nudged: false }, reset: true };"],
  ["a changed base resets", "if (g.base === cur.key) return { gate: g, reset: false };", "if (g.base === cur.key || g.base) return { gate: g, reset: false };"],
  ["the same base keeps the record", "if (g.base === cur.key) return { gate: g, reset: false };", "if (g.base === cur.key) return { gate: { ...g, nudged: false }, reset: true };"],
  ["commits on top keep the record", "if (prevRef === cur.ref && onlyCommits(prevId))", "if (false && onlyCommits(prevId))"],
  ["a changed ref resets", "if (prevRef === cur.ref && onlyCommits(prevId))", "if (onlyCommits(prevId))"],
  ["a reset clears the counted move", "asked: false, blocked: false, lines: null, countedAs: null, base: cur.key }", "asked: false, blocked: false, lines: null, countedAs: g.countedAs, base: cur.key }"],
]);

const P = (n) => Array.from({ length: n }, (_, i) => `src/f${i + 1}.mjs`);
const G0 = { paths: [], nudged: false, drift: false, asked: false, blocked: false, lines: null, countedAs: null };
const W = (m, o) => m.decideWrite({ g: G0, written: ["src/a.mjs"], level: "nudge", approved: null, snoozed: false, typedForm: "/p", ...o });
const S = (m, o) => m.decideStop({ g: { ...G0, paths: P(6) }, level: "hard", approved: null, hasPlan: false, lines: null, stopHookActive: false, ...o });

/** Each case → true when the module behaves as the gate must. */
export const CASES = Object.freeze({
  "5 files no nudge": (m) => W(m, { g: { ...G0, paths: P(4) } }).out === null,
  "6th file nudges": (m) => W(m, { g: { ...G0, paths: P(5) }, written: ["src/f6.mjs"] }).out?.kind === "nudge",
  "nudged once": (m) => W(m, { g: { ...G0, paths: P(6), nudged: true } }).out === null,
  "snoozed": (m) => W(m, { g: { ...G0, paths: P(6) }, snoozed: true }).out === null,
  "docs do not count": (m) => W(m, { g: { ...G0, paths: Array.from({ length: 9 }, (_, i) => `docs/d${i}.md`) } }).out === null,
  "drift once": (m) => W(m, { g: { ...G0, drift: true }, written: ["web/x.mjs"], approved: { files: [{ path: "src/a.mjs", mode: "edit" }] } }).out === null,
  "drift nudges": (m) => W(m, { written: ["web/x.mjs"], approved: { files: [{ path: "src/a.mjs", mode: "edit" }] } }).out?.kind === "drift",
  "hard asks": (m) => W(m, { level: "hard" }).out?.kind === "ask",
  "hard asks once": (m) => W(m, { level: "hard", g: { ...G0, asked: true } }).out === null,
  "nudge level never asks": (m) => W(m, { level: "nudge", g: { ...G0, paths: P(6), nudged: true } }).out === null && W(m, {}).out?.kind !== "ask",
  "warn level": (m) => m.gateLevel("warn", ["plan-only"]) === "warn",
  "hard stop blocks": (m) => !!S(m).block,
  "stop once": (m) => S(m, { g: { ...G0, paths: P(6), blocked: true } }).block === null,
  "stop_hook_active": (m) => S(m, { stopHookActive: true }).block === null,
  "approved no block": (m) => S(m, { approved: { files: [] } }).block === null,
  "nudge level no block": (m) => S(m, { level: "nudge" }).block === null,
  "ignored counted once": (m) => S(m, { level: "nudge", g: { ...G0, nudged: true, countedAs: "count" } }).ignored === null,
  "later plan resets": (m) => S(m, { level: "nudge", hasPlan: true, g: { ...G0, nudged: true, countedAs: "count" } }).ignored === "reset",
  "base: no cur keeps": (m) => m.bindBase({ ...G0, nudged: true, base: null }, null).reset === false,
  "base: same keeps": (m) => m.bindBase({ ...G0, nudged: true, base: `${"a".repeat(40)} refs/heads/m` }, { key: `${"a".repeat(40)} refs/heads/m`, ref: "refs/heads/m" }).gate.nudged === true,
  "base: moved resets": (m) => {
    const r = m.bindBase({ ...G0, nudged: true, asked: true, countedAs: "count", base: `${"a".repeat(40)} refs/heads/m` }, { key: `${"b".repeat(40)} refs/heads/m`, ref: "refs/heads/m" });
    return r.reset === true && r.gate.nudged === false && r.gate.asked === false && r.gate.countedAs === null;
  },
  "base: commits on top keep": (m) => m.bindBase({ ...G0, nudged: true, base: `${"a".repeat(40)} refs/heads/m` }, { key: `${"b".repeat(40)} refs/heads/m`, ref: "refs/heads/m" }, () => true).gate.nudged === true,
  "base: another ref resets": (m) => m.bindBase({ ...G0, nudged: true, base: `${"a".repeat(40)} refs/heads/m` }, { key: `${"a".repeat(40)} refs/heads/o`, ref: "refs/heads/o" }, () => true).reset === true,
  "ignored ask counts": (m) => S(m, { level: "nudge", g: { ...G0, asked: true } }).ignored === "count",
});

export async function runMutations({ src = SRC } = {}) {
  const text = fs.readFileSync(src, "utf8");
  const results = [];
  const base = await import(pathToFileURL(src).href);
  const failing = Object.entries(CASES).filter(([, f]) => !f(base)).map(([n]) => n);
  if (failing.length) return { ok: false, baseFailing: failing, results };
  for (const [i, [name, from, to]] of MUTATIONS.entries()) {
    if (!text.includes(from)) {
      results.push({ name, status: "stale" });
      continue;
    }
    const file = path.join(path.dirname(src), `.gate-mutant-${process.pid}-${i}.mjs`);
    fs.writeFileSync(file, text.replace(from, to));
    try {
      const m = await import(pathToFileURL(file).href);
      const killedBy = Object.entries(CASES).find(([, f]) => {
        try {
          return !f(m);
        } catch {
          return true;
        }
      });
      results.push({ name, status: killedBy ? "killed" : "survived", by: killedBy?.[0] ?? null });
    } finally {
      fs.rmSync(file, { force: true });
    }
  }
  return { ok: results.every((r) => r.status === "killed"), baseFailing: [], results };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await runMutations();
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else {
    if (r.baseFailing.length) console.log(`the unmutated gate fails: ${r.baseFailing.join(", ")}`);
    for (const x of r.results) console.log(`${x.status.padEnd(8)} ${x.name}${x.by ? ` (by ${x.by})` : ""}`);
  }
  process.exitCode = r.ok ? 0 : r.results.some((x) => x.status === "stale") ? 2 : 1;
}
