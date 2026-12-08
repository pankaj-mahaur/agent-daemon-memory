// One readable markdown summary per run: what ran, what was skipped and why,
// counts, trust flags, and the next step. A run that verified nothing never
// reads as a pass.

import { BUDGETS } from "./select.mjs";

const where = (s) => (s && s !== "." ? ` (${s})` : "");
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const counts = (c) => (c ? `${c.passed} passed, ${c.failed} failed, ${c.skipped} skipped` : null);

/** The run's verdict: "fail" | "pass" | "nothing" | "no-tests". */
export function verdict(plan, results = []) {
  if (plan.nothing) return "nothing";
  if (results.some((r) => r.status === "fail" || r.status === "timeout" || r.status === "error")) return "fail";
  const testsPassed = results.some((r) => r.id === "unit-tests" && r.status === "pass");
  if (!testsPassed && plan.noTests?.length) return "no-tests";
  if (!results.some((r) => r.status === "pass")) return "nothing";
  return "pass";
}

/**
 * @param {{plan: any, results?: any[], detection?: any, tools?: Record<string,string|null>, file?: string, at?: number, ran?: boolean}} o
 */
export function renderSummary({ plan, results = [], detection, tools, file, at = Date.now(), ran = true }) {
  const v = verdict(plan, results);
  const L = [];
  L.push(`# Verify summary`);
  L.push("");
  L.push(`- When: ${new Date(at).toISOString()}`);
  if (detection) L.push(`- Project: ${detection.root}`);
  L.push(`- Budget: ${plan.budget} (${BUDGETS[plan.budget].label})`);
  if (tools) L.push(`- Tools: ${Object.entries(tools).map(([k, x]) => `${k} ${x ?? "not found"}`).join(", ")}`);
  L.push("");
  if (plan.nothing) {
    L.push(`**No applicable technique for ${plan.nothing}; ran nothing.** This is not a pass.`);
  } else {
    const head = { pass: "All selected checks passed.", fail: "**Some checks failed.**", "no-tests": "**No tests found — never a pass.**", nothing: "**Nothing was verified.** This is not a pass." }[v];
    L.push(head);
    L.push("");
    if (ran) {
      L.push("## Ran");
      if (!results.length) L.push("- (nothing)");
      for (const r of results) {
        const extra = [counts(r.counts), r.exitCode != null ? `exit ${r.exitCode}` : null, r.durationMs ? secs(r.durationMs) : null, r.reason].filter(Boolean).join(", ");
        L.push(`- ${r.status.toUpperCase()} ${r.title ?? r.id}${where(r.stack)}${extra ? ` — ${extra}` : ""}`);
      }
    } else {
      L.push("## Plan");
      for (const t of plan.techniques) L.push(`- ${t.title}${where(t.stack)} — ${t.reason}; ~${t.estimate} s (time box ${t.timeBox} s)`);
    }
    L.push("");
    L.push("## Skipped");
    if (!plan.skipped.length) L.push("- (none)");
    for (const s of plan.skipped) L.push(`- ${s.id === "*" ? "everything" : s.id}${where(s.stack)} — ${s.reason}`);
  }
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
  else if (v === "fail") L.push("- Fix the failing checks above, then run verify again.");
  else if (v === "no-tests") L.push(`- No tests found in ${plan.noTests.join(", ")}: offer to add a first test (new test dependencies need the user's OK).`);
  else if (plan.skipped.some((s) => s.budget)) L.push("- Run verify-run for the full plan.");
  else L.push("- Done for this diff.");
  if (file) {
    L.push("");
    L.push(`Summary file: ${file}`);
  }
  return L.join("\n") + "\n";
}
