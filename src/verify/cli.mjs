// The verify engine's command line (bin/verify.mjs, the plugin's server/verify.mjs and
// `agent-daemon-memory verify`):
//   run    [--budget agent|full] [--cwd <dir>] [--json] [--session <id>]   plan, run, write the summary
//   plan   [--budget agent|full] [--cwd <dir>] [--json]                    plan only; runs and writes nothing
//   report [--cwd <dir>] [--json]                                          the last summary
//   status [--cwd <dir>] [--json]                                          the last verdict, one line
//   config [guard=on|off] [recorder=on|off]                                show or change the settings
// Exit codes: 0 done (a summary that verified nothing says so), 1 a check failed, 2 usage.

import path from "node:path";
import { detectProject } from "./detect.mjs";
import { selectTechniques, BUDGETS } from "./select.mjs";
import { runPlan, probeTools } from "./run.mjs";
import { renderSummary, verdict } from "./summary.mjs";
import fs from "node:fs";
import { takeBoundSession, getRunState, readSummary, sessionSummaryPath, setRunState, summaryPath, writeSummary, writePrivate } from "./state.mjs";
import { writeEvidence } from "./evidence.mjs";
import { setVerifySetting, verifySetting } from "./settings.mjs";
import { lastRunPath, verifyStatus } from "./status.mjs";

export const VERIFY_USAGE = `verify run|plan|report|status [--budget agent|full] [--mode auto|nonstop] [--cwd <dir>] [--json] [--session <id>]
       verify config [guard=on|off] [recorder=on|off]
  run     plan the checks for this diff, run them (agent: 60 s; full: 5 min) and write the summary
  plan    show the plan only (runs nothing)
  report  print the last summary
  status  the last verdict for this project
  config  the trust guard (on by default) and the test-run recorder (off by default)`;

export function parseVerifyArgs(argv) {
  const o = { cmd: argv[0], budget: "agent", mode: "auto", cwd: process.cwd(), json: false, session: null, sets: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--budget") o.budget = argv[++i];
    else if (a === "--cwd") o.cwd = argv[++i];
    else if (a === "--json") o.json = true;
    else if (a === "--session") o.session = argv[++i];
    else if (a === "--mode") o.mode = argv[++i];
    else if (o.cmd === "config" && /^\w+=\w+$/.test(a)) o.sets.push(a.split("="));
    else return { error: `unknown option ${a}` };
  }
  if (!["run", "plan", "report", "status", "config"].includes(o.cmd)) return { error: o.cmd ? `unknown command ${o.cmd}` : "a command is needed" };
  if (!["auto", "nonstop"].includes(o.mode)) return { error: `unknown mode "${o.mode}" (auto, nonstop)` };
  if (!BUDGETS[o.budget]) return { error: `unknown budget "${o.budget}" (agent, full)` };
  if (!o.cwd) return { error: "--cwd needs a folder" };
  o.cwd = path.resolve(o.cwd);
  return o;
}

const planJson = (plan) => ({
  budget: plan.budget,
  nothing: plan.nothing,
  estimateSeconds: plan.estimate ?? 0,
  techniques: plan.techniques.map((t) => ({ id: t.id, title: t.title, stack: t.stack, reason: t.reason, estimateSeconds: t.estimate, timeBoxSeconds: t.timeBox, commands: t.commands.map((c) => [c.tool, ...c.args]) })),
  skipped: plan.skipped,
  noTests: plan.noTests,
  notes: plan.notes,
});

export async function verifyMain(argv = process.argv.slice(2), { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env } = {}) {
  if (!argv.length || ["help", "--help", "-h"].includes(argv[0])) {
    out(VERIFY_USAGE);
    return argv.length ? 0 : 2;
  }
  const o = parseVerifyArgs(argv);
  if (o.error) {
    err(`${o.error}\n${VERIFY_USAGE}`);
    return 2;
  }
  if (o.cmd === "config") {
    try {
      for (const [k, v] of o.sets) setVerifySetting(k, v, { env, interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY) });
    } catch (e) {
      err(e.message);
      return 2;
    }
    const cur = { guard: verifySetting("guard", { env }), recorder: verifySetting("recorder", { env }) };
    out(o.json ? JSON.stringify(cur) : `guard=${cur.guard} recorder=${cur.recorder}${o.sets.some(([k]) => k === "recorder") ? "\nThe recorder's hook is installed by setup: run setup again in your own terminal." : ""}`);
    return 0;
  }
  if (o.cmd === "status") {
    const s = verifyStatus(o.cwd, { env, session: o.session });
    out(o.json ? JSON.stringify(s) : s.text);
    return 0;
  }
  if (o.cmd === "report") {
    // With a session: the summary its own last run wrote (run state), else the project's last one.
    const st = o.session ? getRunState(o.cwd, o.session, { env }) : null;
    let text = null;
    if (st?.sessionSummary) {
      try {
        text = fs.readFileSync(st.sessionSummary, "utf8");
      } catch {}
    }
    text ??= readSummary(o.cwd, { env });
    if (o.json) out(JSON.stringify({ file: summaryPath(o.cwd, { env }), summary: text }));
    else out(text ?? `No verify summary for ${o.cwd} yet. Run: verify run`);
    return 0;
  }
  const detection = detectProject(o.cwd);
  const plan = selectTechniques(detection, { budget: o.budget });
  if (o.cmd === "plan") {
    if (o.json) out(JSON.stringify({ project: detection.root, plan: planJson(plan) }, null, 2));
    else out(renderSummary({ plan, detection, ran: false }));
    return 0;
  }
  // An empty --session (a host that left ${CLAUDE_SESSION_ID} unfilled) falls back to the hook's binding.
  const given = (v) => (typeof v === "string" && v.trim() && !v.includes("${") ? v.trim() : null);
  // Taken before the run (the binding lasts 2 min), and always: a leftover never reaches a later run.
  const bound = takeBoundSession(o.cwd, { env });
  const session = given(o.session) ?? given(env.AD_SESSION_ID) ?? bound ?? "cli";
  const tools = probeTools(["node", ...(detection.stacks.some((s) => s.kind === "js") ? ["npm"] : []), ...(detection.stacks.some((s) => s.kind === "python") ? ["python"] : [])], { env });
  const results = plan.nothing ? [] : await runPlan(plan, { env, onProgress: (m) => (o.json ? null : err(m)) });
  const at = Date.now();
  const file = summaryPath(o.cwd, { env });
  const text = renderSummary({ plan, results, detection, tools, file, at });
  writeSummary(o.cwd, text, { env });
  const sessionSummary = writePrivate(sessionSummaryPath(o.cwd, session, { env }), text);
  writeEvidence(o.cwd, results, { env, now: at, budget: o.budget, sessionId: session });
  const v = verdict(plan, results);
  setRunState(o.cwd, session, { budget: o.budget, mode: o.mode, verdict: v, summary: file, sessionSummary }, { env, now: at });
  writePrivate(lastRunPath(o.cwd, { env }), JSON.stringify({ at, budget: o.budget, mode: o.mode, verdict: v, summary: file }) + "\n");
  if (o.json) out(JSON.stringify({ verdict: v, file, plan: planJson(plan), results: results.map((r) => ({ id: r.id, stack: r.stack, status: r.status, reason: r.reason, exitCode: r.exitCode, durationMs: r.durationMs, counts: r.counts })) }, null, 2));
  else out(text);
  return v === "fail" ? 1 : 0;
}
