// The plan for this project's current diff, as text, without running anything: what
// verify would run, the exact commands and why. The verify_plan MCP tool prints this.
// Read-only: it reads the project's files and asks git for the diff; it starts no
// check and writes no file.

import { detectProject } from "./detect.mjs";
import { scrubCommand } from "./evidence.mjs";
import { BUDGETS, selectTechniques } from "./select.mjs";
import { uncheckedLines } from "./unchecked.mjs";

const where = (s) => (s && s !== "." ? ` (${s})` : "");

/** @returns {{ text: string, plan: ReturnType<typeof selectTechniques>, detection: ReturnType<typeof detectProject> }} */
export function verifyPlan(cwd, { budget = "agent" } = {}) {
  const detection = detectProject(cwd);
  const plan = selectTechniques(detection, { budget });
  const L = [];
  L.push(`Verify plan for ${detection.root} (budget ${budget}, ${BUDGETS[budget].label}). Nothing was run.`);
  if (detection.changed == null) L.push("Diff: not a git work tree, so the whole project.");
  else if (detection.changed.length === 0) L.push("Diff: none against HEAD, so the whole project.");
  else L.push(`Diff: ${detection.changed.length} changed file${detection.changed.length === 1 ? "" : "s"} against HEAD.`);
  if (plan.nothing) {
    L.push("");
    L.push(`Nothing to run for ${plan.nothing}. This is not a pass.`);
  } else {
    L.push("");
    L.push("Would run:");
    if (!plan.techniques.length) L.push("- (nothing)");
    for (const t of plan.techniques) {
      L.push(`- ${t.title}${where(t.stack)}: ${t.reason}; about ${t.estimate} s, time box ${t.timeBox} s`);
      for (const c of t.commands) L.push(`    ${scrubCommand([c.tool, ...c.args])}`);
    }
    L.push("");
    L.push("Skipped:");
    if (!plan.skipped.length) L.push("- (none of the engine's own checks)");
    for (const s of plan.skipped) L.push(`- ${s.id === "*" ? "everything" : s.id}${where(s.stack)}: ${s.reason}`);
  }
  const open = uncheckedLines(plan);
  if (open.length) L.push("", "Not checked by the engine, before or after a run:", ...open);
  for (const n of plan.notes ?? []) L.push(`Note: ${n}`);
  L.push("");
  L.push("Run it with verify-run (the full plan) or `verify run`. A toolchain that is not installed shows as not set up in the run, with the step that would set it up.");
  return { text: L.join("\n") + "\n", plan, detection };
}

export const verifyPlanText = (cwd, opts) => verifyPlan(cwd, opts).text;
