// One readable markdown summary per run: what ran, what was skipped and why,
// counts, trust flags, and the next step. A run that verified nothing never
// reads as a pass.

import { BUDGETS } from "./select.mjs";
import { uncheckedLines } from "./unchecked.mjs";

const where = (s) => (s && s !== "." ? ` (${s})` : "");
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const counts = (c) => (c ? `${c.passed} passed, ${c.failed} failed, ${c.skipped} skipped` : null);
const countsOf = (r) => counts(r.counts) ?? (r.id === "unit-tests" && r.status === "pass" ? "tests ran, counts unknown" : null);

/**
 * The run's verdict: "fail" | "pass" | "incomplete" | "counts-unknown" | "nothing" | "no-tests".
 * counts-unknown: the tests ran and exited 0 but the runner printed no counts the engine can
 * read (a plain `node test.js`). It is reported as what it is, and is never a pass.
 */
export function verdict(plan, results = []) {
  if (plan.nothing) return "nothing";
  if (results.some((r) => r.status === "fail" || r.status === "timeout" || r.status === "error")) return "fail";
  // A planned test step that didn't run, or ran without readable counts, is never a pass.
  const tests = results.filter((r) => r.id === "unit-tests");
  if (tests.some((r) => r.status === "skip" || r.status === "not-set-up")) return "incomplete";
  if (tests.some((r) => r.status === "pass" && !r.counts)) return "counts-unknown";
  const testsPassed = results.some((r) => r.id === "unit-tests" && r.status === "pass");
  if (!testsPassed && plan.noTests?.length) return "no-tests";
  if (!results.some((r) => r.status === "pass")) return "nothing";
  return "pass";
}

/**
 * @param {{plan: any, results?: any[], detection?: any, tools?: Record<string,string|null>, file?: string, at?: number, ran?: boolean}} o
 */
export function renderSummary({ plan, results = [], detection, tools, file, at = Date.now(), ran = true, mode = null }) {
  const v = verdict(plan, results);
  const open = uncheckedLines(plan);
  const L = [];
  L.push(ran ? "# Verify summary" : "# Verify plan (nothing has run)");
  L.push("");
  L.push(`- When: ${new Date(at).toISOString()}`);
  if (detection) L.push(`- Project: ${detection.root}`);
  L.push(`- Budget: ${plan.budget} (${BUDGETS[plan.budget].label})`);
  if (mode) L.push(`- Work mode: ${mode.label}${mode.note ? ` (${mode.note})` : ""}`);
  if (tools) L.push(`- Tools: ${Object.entries(tools).map(([k, x]) => `${k} ${x ?? "not found"}`).join(", ")}`);
  L.push("");
  if (plan.nothing) {
    L.push(`**No applicable technique for ${plan.nothing}; ran nothing.** This is not a pass.`);
  } else {
    const head = { pass: "All selected checks passed.", fail: "**Some checks failed.**", "no-tests": "**No tests found — never a pass.**", incomplete: "**Incomplete: a planned test step did not run.** This is not a pass.", "counts-unknown": "**Ran, exit 0, counts unknown.** The tests ran and exited 0, but the runner printed no counts the engine can read, so the run is not confirmed. This is not a pass.", nothing: "**Nothing was verified.** This is not a pass." }[v];
    if (!ran) L.push(`**This is only the plan: no check has run yet.**${v === "no-tests" ? " No tests were found in this project." : ""}`);
    else L.push(v === "pass" && open.length ? `${head} They don't cover all of this change: see "Not checked by the engine" below.` : head);
    L.push("");
    if (ran) {
      L.push("## Ran");
      if (!results.length) L.push("- (nothing)");
      for (const r of results) {
        const extra = [countsOf(r), r.exitCode != null ? `exit ${r.exitCode}` : null, r.durationMs ? secs(r.durationMs) : null, r.reason].filter(Boolean).join(", ");
        L.push(`- ${r.status.toUpperCase()} ${r.title ?? r.id}${where(r.stack)}${extra ? ` — ${extra}` : ""}`);
        if (r.setup) L.push(`  - to set up: ${r.setup}`);
      }
    } else {
      L.push("## Plan");
      for (const t of plan.techniques) L.push(`- ${t.title}${where(t.stack)} — ${t.reason}; ~${t.estimate} s (time box ${t.timeBox} s)`);
    }
    L.push("");
    L.push("## Skipped");
    if (!plan.skipped.length) L.push("- (none of the engine's own checks)");
    for (const s of plan.skipped) L.push(`- ${s.id === "*" ? "everything" : s.id}${where(s.stack)} — ${s.reason}`);
  }
  if (open.length) L.push("", "## Not checked by the engine", ...open);
  if (plan.notes?.length) {
    L.push("");
    for (const n of plan.notes) L.push(`Note: ${n}`);
  }
  L.push("");
  L.push("## Trust flags");
  L.push("- not checked yet (verify-trust checks the diff for weakened tests)");
  L.push("");
  L.push("## Next step");
  if (plan.nothing) L.push("- Nothing to run for this change. If it does touch behaviour, add or run a test by hand.");
  else if (!ran && !plan.techniques.length) L.push("- No check fits the budget or this project: say so. That is not a pass.");
  else if (!ran && mode?.modes?.includes("read-only")) L.push("- Report this plan as it is: the read-only work mode runs nothing.");
  else if (!ran) L.push("- Run it: the same command with `run` in place of `plan` (`verify run`; add `--budget full` for the full plan). Only a run's summary says what passed.");
  else if (v === "incomplete") L.push(results.some((r) => r.status === "not-set-up") ? "- A toolchain is not set up (see \"to set up\" above). Report the check as not run and go on; installing one is the user's own request." : "- Make the skipped test step runnable (install the project's dependencies or the runner), then run verify again.");
  else if (v === "counts-unknown") L.push("- Use a runner that prints counts (node --test, vitest, jest, pytest, TAP), or read the test output yourself and say that you did.");
  else if (v === "fail") L.push("- Fix the failing checks above, then run verify again.");
  else if (v === "no-tests") L.push(`- No tests found in ${plan.noTests.join(", ")}: add a first test if the change needs one, with the runner the project has (no new dependency), or report that nothing tests it.`);
  else if (plan.skipped.some((s) => s.budget)) L.push("- Run verify-run for the full plan.");
  else if (open.length) L.push("- The engine's checks are done for this diff.");
  else L.push("- Done for this diff.");
  if (open.length) L.push("- Go through \"Not checked by the engine\": do what its guides say, or report each line as not checked.");
  if (file) {
    L.push("");
    L.push(`Summary file: ${file}`);
  }
  return L.join("\n") + "\n";
}
