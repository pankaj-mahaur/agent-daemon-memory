// The verify engine's command line (bin/verify.mjs, the plugin's server/verify.mjs and
// `agent-daemon-memory verify`):
//   run    [--budget agent|full] [--cwd <dir>] [--json] [--session <id>]   plan, run, write the summary
//   plan   [--budget agent|full] [--cwd <dir>] [--json]                    plan only; runs and writes nothing
//   report [--cwd <dir>] [--json]                                          the last summary
//   trust  [--cwd <dir>] [--json] [--base <ref>] [--no-mutate]            the trust gate on the diff
//   status [--cwd <dir>] [--json]                                          the last verdict, one line
//   config [guard=on|off] [recorder=on|off] [stopcheck=block|warn|off]    show or change the settings
//          (loosening guard or stopcheck needs your own terminal and a typed code)
//   trust-repo [--cwd <dir>]                                              trust this repo's own commands to run (your own terminal)
// The session's work mode (plan D13) shapes run and trust: read-only and plan-only run no
// repo scripts (run shows the plan), auto keeps the 60 s agent budget, nonstop runs the full plan.
// nonstop comes only from the user (the session's mode; an env var may only tighten):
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
import { mutate, mutationTrustItems } from "./mutate.mjs";
import { fingerprintTrusted, grantFingerprints, refusalText, repoTrust } from "./repo-trust.mjs";
import { confirmUser, userOnlyGate } from "./user-gate.mjs";
import { command as productCommand } from "../product.mjs";
import { adRoot } from "../ad-root.mjs";
import { MODE_NAMES, combine, currentSession, modeRecordState, readMode, label as modeLabel } from "../hooks/work-mode.mjs";
import { redactSecrets } from "../security/secret-patterns.mjs";
import { envMayLoosen, setVerifySetting, stopcheckSetting, verifySetting } from "./settings.mjs";
import { lastRunPath, verifyStatus } from "./status.mjs";
import { treeOf } from "./fingerprint.mjs";
import { worktreeOf } from "./worktree.mjs";

export const VERIFY_USAGE = `verify run|plan|report|trust|trust-repo|status [--budget agent|full] [--cwd <dir>] [--json] [--session <id>] [--mode <name>] [--base <ref>] [--no-mutate]
       verify config [guard=on|off] [recorder=on|off] [stopcheck=block|warn|off]
  run     plan the checks for this diff, run them (agent: 60 s; full: 5 min) and write the summary
  plan    show the plan only (runs nothing)
  report  print the last summary
  trust   the trust gate on the diff: tamper flags, and mutation on changed lines where a tool is installed
  trust-repo  trust this repo's own commands (its npm scripts, test runner, mutation tool) to run: your own terminal, a typed code. verify runs the repo's own tests, so a pass is only as trustworthy as the repo
  status  the last verdict for this project
  config  the trust guard (on by default), the test-run recorder (off by default) and the Stop check (block by default: blocks once when the turn says done on changed code with no verify evidence)
  --mode  only tightens the session's work mode (the most restrictive wins); it never grants nonstop`;

// An empty or unfilled session id (a host that left ${CLAUDE_SESSION_ID} as it is) is no session.
const given = (v) => (typeof v === "string" && v.trim() && !v.includes("${") ? v.trim() : null);

/**
 * The session's work mode and what it means for verification (plan D13).
 * `override` (--mode) only tightens: it is combined with the session's modes and the most
 * restrictive wins. An unknown mode name throws (the CLI exits 2). A session mode record that
 * exists but can't be read fails safe: nothing runs.
 * nonstop is never taken from `override` (an agent chooses that flag): it comes only from the
 * user, as the session's mode (AD_VERIFY_MODE=nonstop in the env no longer counts: an env var may only tighten).
 * @returns {{ modes: string[], label: string, runs: boolean, budget: string|null, note: string }}
 */
export function verifyMode({ cwd, session, override, env = process.env, also = [] } = {}) {
  const named = override ? String(override).split(/[+,]/).map((m) => m.trim()).filter(Boolean) : [];
  const unknown = named.filter((m) => !MODE_NAMES.includes(m));
  if (unknown.length) throw new Error(`unknown work mode ${unknown.map((m) => JSON.stringify(m)).join(", ")} (known: ${MODE_NAMES.join(", ")})`);
  // The safer rule: a passed --mode can only tighten, so nonstop in it grants nothing.
  const asked = named.filter((m) => m !== "nonstop");
  const ignoredNonstop = named.length !== asked.length;
  const userNonstop = envMayLoosen() && String(env.AD_VERIFY_MODE ?? "").toLowerCase() === "nonstop" ? ["nonstop"] : [];
  const root = adRoot({ env });
  const s = given(session) ?? given(env.AD_SESSION_ID) ?? given(env.CLAUDE_CODE_SESSION_ID) ?? currentSession(cwd, { root });
  // `also`: more sessions whose modes count too (the model-callable tools pass every session they can
  // name, so choosing another session id never loosens the mode). Modes only combine: the most restrictive wins.
  const all = [...new Set([s, ...also.map(given)].filter(Boolean))];
  const states = all.map((x) => modeRecordState(x, { root }));
  const state = states.includes("corrupt") ? "corrupt" : states.includes("ok") ? "ok" : "missing";
  const sessionModes = all.flatMap((x, i) => (states[i] === "ok" ? readMode(x, { root }).modes : []));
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
  if (!["run", "plan", "report", "trust", "trust-repo", "status", "config"].includes(o.cmd)) return { error: o.cmd ? `unknown command ${o.cmd}` : "a command is needed" };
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

export async function verifyMain(argv = process.argv.slice(2), { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env, gate = {} } = {}) {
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
      // `gate`: seams for tests (isTTY, ancestry, tty, code); the real CLI passes none.
      const interactive = gate.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
      for (const [k, v] of o.sets) {
        // Loosening needs the shared user-only gate (setVerifySetting) and a typed code, like `protect off`.
        const loosens = (k === "guard" && v === "off") || (k === "stopcheck" && (v === "warn" || v === "off"));
        if (loosens && interactive && !userOnlyGate({ env, isTTY: () => true, ancestry: gate.ancestry }).ok === false) {
          const c = await confirmUser({ what: k === "guard" ? "Turn the verify trust guard off (test edits are then not checked)" : `Set the verify Stop check to ${v} (a reply can then say done on unverified code)`, env, isTTY: () => true, ancestry: gate.ancestry, tty: gate.tty, code: gate.code });
          if (!c.ok) throw new Error(`Loosening ${k} is the user's decision, in your own terminal with a typed code (${c.text.replace(/\s*Nothing changed\.$/, "").replace(/; nothing changed$/, "")}). Nothing changed.`);
        }
        setVerifySetting(k, v, { env, interactive, ancestry: gate.ancestry });
      }
    } catch (e) {
      err(e.message);
      return 2;
    }
    const cur = { guard: verifySetting("guard", { env }), recorder: verifySetting("recorder", { env }), stopcheck: stopcheckSetting({ env }) };
    out(o.json ? JSON.stringify(cur) : `guard=${cur.guard} recorder=${cur.recorder} stopcheck=${cur.stopcheck}${o.sets.some(([k]) => k === "recorder") ? "\nThe recorder's hook is installed by setup: run setup again in your own terminal." : ""}`);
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
  if (o.cmd === "trust-repo") return trustRepoMain(o, { out, err, env, gate });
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
  let ran;
  try {
    ran = await runChecks({ cwd: o.cwd, budget: o.budget, session: o.session, detection, plan, mode, env, onProgress: (m) => (o.json ? null : err(m)) });
  } catch (e) {
    if (e?.code !== "REPO_UNTRUSTED") throw e;
    // A real terminal may be asked now; anything else is told how, and nothing runs.
    const ok = await askRepoTrust(e.trust, { env, gate, out: err });
    if (!ok.ok) {
      err(`${ok.text}\nRan nothing: this repo's commands are not trusted yet. This is not a pass. Run \`${productCommand("verify trust-repo")}\` in your own terminal.`);
      return 2;
    }
    ran = await runChecks({ cwd: o.cwd, budget: o.budget, session: o.session, detection, plan, mode, env, onProgress: (m) => (o.json ? null : err(m)) });
  }
  const { verdict: v, file, results, text, lessons } = ran;
  if (o.json) out(JSON.stringify({ verdict: v, mode: mode.label, file, lessonsOffered: lessons.offered.length, plan: planJson(plan), results: results.map((r) => ({ id: r.id, stack: r.stack, status: r.status, reason: r.reason, setup: r.setup, cause: r.cause, exitCode: r.exitCode, durationMs: r.durationMs, counts: r.counts })) }, null, 2));
  else out(lessons.offered.length ? `${text}\n${lessons.offered.length} lesson${lessons.offered.length === 1 ? "" : "s"} from repeated failures waiting for your review (nothing is saved until you accept it).\n` : text);
  return v === "fail" ? 1 : 0;
}

/**
 * Ask the user (own terminal, typed code) to trust what a plan runs, and record it. Anything that is not the user's own
 * terminal gets { ok: false, text } and nothing is recorded.
 */
async function askRepoTrust(trust, { env, gate = {}, out = () => {}, extra = [] }) {
  const g = userOnlyGate({ env, isTTY: gate.isTTY, ancestry: gate.ancestry });
  const items = [...trust.items, ...extra];
  const todo = items.filter((i) => !i.trusted);
  if (!g.ok) return { ok: false, text: `verify: this repo's own commands have not been trusted yet, and ${g.text}.` };
  if (!todo.length) return { ok: true };
  out(`verify runs this repo's own commands under your account. ${todo.length} not trusted yet in ${trust.root} (hash ${trust.hash}):`);
  for (const i of todo) out(`  ${i.shown}`);
  out("A pass from verify is only as trustworthy as the repo's own tests. A changed command asks again.");
  const c = await confirmUser({ what: `Trust these ${todo.length} command${todo.length === 1 ? "" : "s"} in ${path.basename(trust.root)} to run`, env, isTTY: gate.isTTY, ancestry: gate.ancestry, tty: gate.tty, code: gate.code });
  if (!c.ok) return { ok: false, text: `verify: ${c.text.replace(/; nothing changed$/, "")}.` };
  grantFingerprints(trust.root, items.map((i) => i.fp), { env });
  return { ok: true };
}

/** verify trust-repo: the whole project's commands (not just this diff's) and its mutation tools; your own terminal. */
async function trustRepoMain(o, { out, err, env, gate }) {
  const detection = detectProject(o.cwd, { changed: [] });
  const plan = selectTechniques(detection, { budget: "full" });
  const trust = repoTrust(plan, detection.root, { env });
  const mut = mutationTrustItems({ repo: detection.root, env }).map((i) => ({ ...i, trusted: fingerprintTrusted(detection.root, i.fp, { env }) }));
  if (trust.nothing && !mut.length) {
    out(`verify trust-repo: nothing in ${detection.root} runs the repo's own commands (${plan.nothing ?? "no commands in the plan"}).`);
    return 0;
  }
  const r = await askRepoTrust(trust, { env, gate, out, extra: mut });
  if (!r.ok) {
    err(r.text);
    return 2;
  }
  out(`verify trust-repo: trusted ${trust.items.length + mut.length} command${trust.items.length + mut.length === 1 ? "" : "s"} in ${detection.root}.`);
  return 0;
}

/**
 * Run a plan's checks and write what the engine keeps: the summary (project and session copy),
 * the evidence, the session's run state and last-run.json, both with `worktreeOf` and the tree fingerprint (`tree`, the tree the checks left; `treeBefore`, the one they started on). The mode gate
 * is the caller's: this runs. The session is --session, AD_SESSION_ID, CLAUDE_CODE_SESSION_ID,
 * the hook's binding, then "cli".
 * @returns {Promise<{ verdict: string, text: string, file: string, session: string, results: any[], at: number, lessons: { offered: any[] } }>}
 */
export async function runChecks({ cwd, budget, session = null, detection, plan, mode, env = process.env, onProgress = () => {} }) {
  // Taken before the run (the binding lasts 2 min), and always: a leftover never reaches a later run.
  const bound = takeBoundSession(cwd, { env });
  const sid = given(session) ?? given(env.AD_SESSION_ID) ?? given(env.CLAUDE_CODE_SESSION_ID) ?? bound ?? "cli";
  // The repo's own commands run under the user's account: only after the user trusted exactly these (repo-trust.mjs).
  if (!plan.nothing) {
    const trust = repoTrust(plan, cwd, { env });
    if (!trust.trusted) throw Object.assign(new Error(refusalText(trust, { userCommand: productCommand("verify trust-repo") })), { code: "REPO_UNTRUSTED", trust });
  }
  const kinds = new Set(detection.stacks.map((s) => s.kind));
  const tools = probeTools(["node", ...(kinds.has("js") ? ["npm"] : []), ...(kinds.has("python") ? ["python"] : []), ...(kinds.has("go") ? ["go"] : []), ...(kinds.has("rust") ? ["cargo"] : []), ...(kinds.has("maven") ? ["java", "mvn"] : []), ...(kinds.has("gradle") ? ["java", "gradle"] : [])], { env });
  // The tree the checks start on, and the one they leave: the record's fingerprint (fingerprint.mjs).
  const treeBefore = treeOf(cwd, { env });
  const results = plan.nothing ? [] : await runPlan(plan, { env, onProgress });
  const tree = treeOf(cwd, { env });
  const at = Date.now();
  const file = summaryPath(cwd, { env });
  const text = renderSummary({ plan, results, detection, tools, file, at, mode });
  writeSummary(cwd, text, { env });
  const sessionSummary = writePrivate(sessionSummaryPath(cwd, sid, { env }), text);
  writeEvidence(cwd, results, { env, now: at, budget, sessionId: sid });
  const v = verdict(plan, results);
  // The same check failing for the same reason in two runs: offered as a lesson, for the user's review.
  let lessons = { offered: [] };
  try {
    lessons = await offerLessons({ cwd, env, now: at });
  } catch {
    // a lesson is a bonus: never part of the verdict
  }
  const ranMode = mode.modes.length ? mode.modes.join("+") : "auto";
  const wt = worktreeOf(cwd, env);
  setRunState(cwd, sid, { budget, mode: ranMode, verdict: v, summary: file, sessionSummary, worktreeOf: wt, tree, treeBefore }, { env, now: at });
  writePrivate(lastRunPath(cwd, { env }), JSON.stringify({ format: STATE_FORMAT, at, budget, mode: ranMode, verdict: v, summary: file, worktreeOf: wt, cwd: path.resolve(cwd), session: sid, tree, treeBefore }) + "\n");
  return { verdict: v, text, file, session: sid, results, at, lessons };
}

const flagLine = (f) => `- ${f.file}: ${f.kind ?? f.id ?? f.code ?? "flag"}${f.detail ? ` — ${f.detail}` : ""}`;

/** verify trust: tamper flags on the diff's tests, then mutation on changed lines (time-boxed, no downloads). */
export async function trustMain(o, mode, { out, err = () => {}, env }) {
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
      mutation = await mutate({ repo: o.cwd, base: o.base, env, timeoutMs: mode.budget === "full" ? 300000 : 60000, stripSecrets: mode.budget !== "full" });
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
