// The verify engine's command line (bin/verify.mjs, the plugin's server/verify.mjs and
// `agent-daemon-memory verify`):
//   run    [--budget agent|full] [--cwd <dir>] [--json] [--session <id>]   plan, run, write the summary
//   plan   [--budget agent|full] [--cwd <dir>] [--json]                    plan only; runs and writes nothing
//   report [--cwd <dir>] [--json]                                          the last summary
//   trust  [--cwd <dir>] [--json] [--base <ref>] [--no-mutate]            the trust gate on the diff
//   status [--cwd <dir>] [--json]                                          the last verdict, one line
//   config [guard=on|off] [recorder=on|off]                                show or change the settings
// The session's work mode (plan D13) shapes run and trust: read-only and plan-only run no
// repo scripts (run shows the plan), auto keeps the 60 s agent budget, nonstop runs the full plan.
// nonstop comes only from the user (the session's mode, or AD_VERIFY_MODE in the hook env):
// --mode can only tighten and never grants it.
// Exit codes: 0 done (a summary that verified nothing says so), 1 a check failed, 2 usage.

import path from "node:path";
import { detectProject } from "./detect.mjs";
import { selectTechniques, BUDGETS } from "./select.mjs";
import { runPlan, probeTools } from "./run.mjs";
import { renderSummary, verdict } from "./summary.mjs";
import fs from "node:fs";
import { STATE_FORMAT, takeBoundSession, getRunState, readSummary, sessionSummaryPath, setRunState, summaryPath, writeSummary, writePrivate } from "./state.mjs";
import { writeEvidence } from "./evidence.mjs";
import { offerLessons } from "./lessons.mjs";
import { trustReport, resolveCommit } from "./trust.mjs";
import { mutate } from "./mutate.mjs";
import { adRoot } from "../ad-root.mjs";
import { MODE_NAMES, combine, currentSession, modeRecordState, readMode, label as modeLabel } from "../hooks/work-mode.mjs";
import { redactSecrets } from "../security/secret-patterns.mjs";
import { setVerifySetting, verifySetting } from "./settings.mjs";
import { lastRunPath, verifyStatus } from "./status.mjs";

export const VERIFY_USAGE = `verify run|plan|report|trust|status [--budget agent|full] [--cwd <dir>] [--json] [--session <id>] [--mode <name>] [--base <ref>] [--no-mutate]
       verify config [guard=on|off] [recorder=on|off]
  run     plan the checks for this diff, run them (agent: 60 s; full: 5 min) and write the summary
  plan    show the plan only (runs nothing)
  report  print the last summary
  trust   the trust gate on the diff: tamper flags, and mutation on changed lines where a tool is installed
  status  the last verdict for this project
  config  the trust guard (on by default) and the test-run recorder (off by default)
  --mode  only tightens the session's work mode (the most restrictive wins); it never grants nonstop`;

/**
 * The session's work mode and what it means for verification (plan D13).
 * `override` (--mode) only tightens: it is combined with the session's modes and the most
 * restrictive wins. An unknown mode name throws (the CLI exits 2). A session mode record that
 * exists but can't be read fails safe: nothing runs.
 * nonstop is never taken from `override` (an agent chooses that flag): it comes only from the
 * user, as the session's mode or AD_VERIFY_MODE=nonstop in the hook env.
 * @returns {{ modes: string[], label: string, runs: boolean, budget: string|null, note: string }}
 */
export function verifyMode({ cwd, session, override, env = process.env } = {}) {
  const named = override ? String(override).split(/[+,]/).map((m) => m.trim()).filter(Boolean) : [];
  const unknown = named.filter((m) => !MODE_NAMES.includes(m));
  if (unknown.length) throw new Error(`unknown work mode ${unknown.map((m) => JSON.stringify(m)).join(", ")} (known: ${MODE_NAMES.join(", ")})`);
  // The safer rule: a passed --mode can only tighten, so nonstop in it grants nothing.
  const asked = named.filter((m) => m !== "nonstop");
  const ignoredNonstop = named.length !== asked.length;
  const userNonstop = String(env.AD_VERIFY_MODE ?? "").toLowerCase() === "nonstop" ? ["nonstop"] : [];
  const root = adRoot({ env });
  const s = session ?? env.AD_SESSION_ID ?? currentSession(cwd, { root });
  const state = s ? modeRecordState(s, { root }) : "missing";
  const sessionModes = state === "ok" ? readMode(s, { root }).modes : [];
  const { modes } = combine([...sessionModes, ...userNonstop, ...asked]);
  const label = modeLabel(modes);
  const ignoredNote = ignoredNonstop && !modes.includes("nonstop") ? "--mode nonstop ignored: only the user sets nonstop" : "";
  const done = (r) => ({ ...r, note: [r.note, ignoredNote].filter(Boolean).join("; ") });
  if (state === "corrupt") return done({ modes, label: `${label} (mode record unreadable)`, runs: false, budget: null, note: "the session's mode record is unreadable, so nothing runs; set the mode again with the mode command" });
  if (modes.includes("read-only")) return done({ modes, label, runs: false, budget: null, note: "plans only; runs no repo scripts" });
  if (modes.includes("plan-only")) return done({ modes, label, runs: false, budget: null, note: "plan only, as verify-plan" });
  if (modes.includes("nonstop")) return done({ modes, label, runs: true, budget: "full", note: "the full plan" });
  return done({ modes, label, runs: true, budget: null, note: modes.length ? "" : "agent budget 60 s unless the full plan was asked for" });
}

export function parseVerifyArgs(argv) {
  const o = { cmd: argv[0], budget: "agent", cwd: process.cwd(), json: false, session: null, mode: null, base: "HEAD", mutate: true, sets: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--budget") o.budget = argv[++i];
    else if (a === "--mode") o.mode = argv[++i];
    else if (a === "--base") o.base = argv[++i];
    else if (a === "--no-mutate") o.mutate = false;
    else if (a === "--cwd") o.cwd = argv[++i];
    else if (a === "--json") o.json = true;
    else if (a === "--session") o.session = argv[++i];
    else if (o.cmd === "config" && /^\w+=\w+$/.test(a)) o.sets.push(a.split("="));
    else return { error: `unknown option ${a}` };
  }
  if (!["run", "plan", "report", "trust", "status", "config"].includes(o.cmd)) return { error: o.cmd ? `unknown command ${o.cmd}` : "a command is needed" };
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
  let mode;
  try {
    mode = verifyMode({ cwd: o.cwd, session: o.session, override: o.mode, env });
  } catch (e) {
    err(`${e.message}\n${VERIFY_USAGE}`);
    return 2;
  }
  if (o.cmd === "trust") return trustMain(o, mode, { out, env });
  if (mode.budget === "full") o.budget = "full";
  const detection = detectProject(o.cwd);
  const plan = selectTechniques(detection, { budget: o.budget });
  if (o.cmd === "plan" || !mode.runs) {
    if (o.json) out(JSON.stringify({ project: detection.root, mode: { name: mode.label, runs: mode.runs }, plan: planJson(plan) }, null, 2));
    else out(renderSummary({ plan, detection, ran: false, mode }) + (o.cmd === "run" ? `\nRan nothing: work mode ${mode.label} (${mode.note}). This is not a pass.` : ""));
    return 0;
  }
  // An empty --session (a host that left ${CLAUDE_SESSION_ID} unfilled) falls back to the hook's binding.
  const given = (v) => (typeof v === "string" && v.trim() && !v.includes("${") ? v.trim() : null);
  // Taken before the run (the binding lasts 2 min), and always: a leftover never reaches a later run.
  const bound = takeBoundSession(o.cwd, { env });
  const session = given(o.session) ?? given(env.AD_SESSION_ID) ?? bound ?? "cli";
  const kinds = new Set(detection.stacks.map((s) => s.kind));
  const tools = probeTools(["node", ...(kinds.has("js") ? ["npm"] : []), ...(kinds.has("python") ? ["python"] : []), ...(kinds.has("go") ? ["go"] : []), ...(kinds.has("rust") ? ["cargo"] : []), ...(kinds.has("maven") ? ["java", "mvn"] : []), ...(kinds.has("gradle") ? ["java", "gradle"] : [])], { env });
  const results = plan.nothing ? [] : await runPlan(plan, { env, onProgress: (m) => (o.json ? null : err(m)) });
  const at = Date.now();
  const file = summaryPath(o.cwd, { env });
  const text = renderSummary({ plan, results, detection, tools, file, at, mode });
  writeSummary(o.cwd, text, { env });
  const sessionSummary = writePrivate(sessionSummaryPath(o.cwd, session, { env }), text);
  writeEvidence(o.cwd, results, { env, now: at, budget: o.budget, sessionId: session });
  const v = verdict(plan, results);
  // The same check failing for the same reason in two runs: offered as a lesson, for the user's review.
  let lessons = { offered: [] };
  try {
    lessons = await offerLessons({ cwd: o.cwd, env, now: at });
  } catch {
    // a lesson is a bonus: never part of the verdict
  }
  const ranMode = mode.modes.length ? mode.modes.join("+") : "auto";
  setRunState(o.cwd, session, { budget: o.budget, mode: ranMode, verdict: v, summary: file, sessionSummary }, { env, now: at });
  writePrivate(lastRunPath(o.cwd, { env }), JSON.stringify({ format: STATE_FORMAT, at, budget: o.budget, mode: ranMode, verdict: v, summary: file }) + "\n");
  if (o.json) out(JSON.stringify({ verdict: v, mode: mode.label, file, lessonsOffered: lessons.offered.length, plan: planJson(plan), results: results.map((r) => ({ id: r.id, stack: r.stack, status: r.status, reason: r.reason, setup: r.setup, cause: r.cause, exitCode: r.exitCode, durationMs: r.durationMs, counts: r.counts })) }, null, 2));
  else out(lessons.offered.length ? `${text}\n${lessons.offered.length} lesson${lessons.offered.length === 1 ? "" : "s"} from repeated failures waiting for your review (nothing is saved until you accept it).\n` : text);
  return v === "fail" ? 1 : 0;
}

const flagLine = (f) => `- ${f.file}: ${f.kind ?? f.id ?? f.code ?? "flag"}${f.detail ? ` — ${f.detail}` : ""}`;

/** verify trust: tamper flags on the diff's tests, then mutation on changed lines (time-boxed, no downloads). */
async function trustMain(o, mode, { out, err = () => {}, env }) {
  let base;
  try {
    base = resolveCommit(o.cwd, o.base, env);
  } catch (e) {
    out(`verify trust: --base ${redactSecrets(String(e?.message ?? e)).text}`);
    return 2;
  }
  o = { ...o, base };
  const report = trustReport({ repo: o.cwd, base: o.base, env });
  let mutation;
  if (!o.mutate) mutation = { status: "skipped", detail: "--no-mutate" };
  else if (!mode.runs) mutation = { status: "skipped", detail: `work mode ${mode.label}: runs no repo scripts` };
  else {
    try {
      mutation = await mutate({ repo: o.cwd, base: o.base, env, timeoutMs: mode.budget === "full" ? 300000 : 60000 });
    } catch (e) {
      mutation = { status: "error", detail: redactSecrets(String(e?.message ?? e)).text.slice(0, 300) };
    }
  }
  if (o.json) {
    out(JSON.stringify({ mode: mode.label, flags: report.flags, info: report.info, files: report.files.map((f) => f.path), mutation }, null, 2));
    return report.flags.length ? 1 : 0;
  }
  const L = ["# Verify trust", "", `- Work mode: ${mode.label}${mode.note ? ` (${mode.note})` : ""}`, `- Test files changed: ${report.files.length}`, ""];
  if (report.flags.length) {
    L.push(`**${report.flags.length} trust flag(s):**`);
    for (const f of report.flags) L.push(flagLine(f));
  } else L.push("No trust flags: no changed test was weakened, skipped or deleted.");
  for (const f of report.info) L.push(`  note ${flagLine(f).slice(2)}`);
  L.push("");
  const m = mutation;
  if (m.status === "ok") L.push(`Mutation (${m.tool ?? "tool"}): ${m.killed ?? 0} killed of ${m.total ?? "?"}${m.survived != null ? `, ${m.survived} survived` : ""}.`);
  else L.push(`Mutation: ${m.status}${m.detail ? ` — ${m.detail}` : ""}. Not a pass.`);
  out(L.join("\n"));
  return report.flags.length ? 1 : 0;
}
