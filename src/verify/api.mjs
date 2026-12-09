// The verify engine as model-callable tools (S-VX): verify_run, verify_trust, verify_status.
// A flows run (and any agent) reaches the engine through the memory MCP server, with no plugin
// root, no shell path and no hook binding. The CLI (verify.mjs) stays for skills and users.
//
//   verifyRunTool({cwd?, budget?, session?})     run the checks, time-boxed (the agent budget, 60 s)
//   verifyTrustTool({cwd?, base?, mutate?})      the trust gate on the diff against `base`
//   verifyStatusTool({cwd?, session?})           the last verdict, with the newest worktree run
//
// Rules, in one place:
//   - `cwd` is the server's project folder or a linked git worktree of its repository
//     (worktree.mjs): anything else is refused before the engine reads or runs anything.
//   - The session's work mode applies as it does to the CLI: read-only and plan-only run nothing
//     (verify_run shows the plan; verify_trust skips mutation). The model can only tighten:
//     `session` names more sessions whose modes combine with the server's own, never fewer.
//   - The agent budget only. A user-set nonstop does not widen what a model call runs.
//   - Text out is scrubbed (secret patterns), and a run that verified nothing never reads as a pass.
//   - Nothing is downloaded or installed: mutation runs only when asked, with a tool already there.

import { adRoot } from "../ad-root.mjs";
import { currentSession } from "../hooks/work-mode.mjs";
import { redactSecrets } from "../security/secret-patterns.mjs";
import { detectProject } from "./detect.mjs";
import { selectTechniques } from "./select.mjs";
import { renderSummary } from "./summary.mjs";
import { runChecks, trustMain, verifyMode } from "./cli.mjs";
import { verdictLabel, verifyStatus } from "./status.mjs";
import { resolveVerifyCwd } from "./worktree.mjs";

const scrub = (t) => redactSecrets(String(t ?? "")).text;
const SESSION_RE = /^[\w.:@-]{1,128}$/;

// One run per folder at a time: a second call would race the first one's summary and state files.
const running = new Set();

const sessionArg = (v) => {
  if (v === undefined || v === null || v === "") return { ok: true, session: null };
  if (typeof v !== "string" || !SESSION_RE.test(v)) return { ok: false, error: "session must be a short id (letters, digits, . _ : @ -)" };
  return { ok: true, session: v };
};

/** The work mode for a tool call: every session the server can name, plus the one the caller named. */
function modeFor({ dir, projectDir, session, env }) {
  const root = adRoot({ env });
  const also = [env.AD_SESSION_ID, env.CLAUDE_CODE_SESSION_ID, currentSession(projectDir, { root }), currentSession(dir, { root })];
  return verifyMode({ cwd: dir, session, env, also });
}

const counts = (results) => {
  const withCounts = results.filter((r) => r.counts);
  if (!withCounts.length) return null;
  const sum = (k) => withCounts.reduce((n, r) => n + (r.counts[k] | 0), 0);
  return { passed: sum("passed"), failed: sum("failed"), skipped: sum("skipped"), total: sum("total") };
};

/** @returns {Promise<string>} the text a tool call returns */
export async function verifyRunTool(args = {}, { projectDir, env = process.env } = {}) {
  const where = resolveVerifyCwd(args.cwd, projectDir, { env });
  if (!where.ok) return where.error;
  if (args.budget !== undefined && args.budget !== "agent") return `verify_run runs the agent budget only (60 s); budget "${scrub(String(args.budget).slice(0, 20))}" is not available to a tool call. The user can run the full plan with verify-run.`;
  const s = sessionArg(args.session);
  if (!s.ok) return s.error;
  let mode;
  try {
    mode = modeFor({ dir: where.dir, projectDir, session: s.session, env });
  } catch (e) {
    return scrub(e.message);
  }
  const detection = detectProject(where.dir);
  const plan = selectTechniques(detection, { budget: "agent" });
  if (!mode.runs) {
    return scrub(`verdict: not-run (work mode ${mode.label}: ${mode.note})\n${renderSummary({ plan, detection, ran: false, mode })}\nRan nothing: work mode ${mode.label}. This is not a pass.`);
  }
  if (running.has(where.dir)) return "A verify run for this folder is already running; ask for its status when it ends.";
  running.add(where.dir);
  try {
    const ran = await runChecks({ cwd: where.dir, budget: "agent", session: s.session, detection, plan, mode, env });
    const c = counts(ran.results);
    const head = [
      `verdict: ${ran.verdict}${ran.verdict === "pass" ? "" : ` (${verdictLabel(ran.verdict)}; this is not a pass)`}`,
      `counts: ${c ? `${c.passed} passed, ${c.failed} failed, ${c.skipped} skipped` : "unknown"}`,
      `folder: ${where.dir}${where.worktree ? " (linked worktree)" : ""}`,
      `session: ${ran.session}`,
      `budget: agent (60 s), work mode ${mode.label}`,
    ];
    return scrub(`${head.join("\n")}\n\n${ran.text}`);
  } finally {
    running.delete(where.dir);
  }
}

/** @returns {Promise<string>} */
export async function verifyTrustTool(args = {}, { projectDir, env = process.env } = {}) {
  const where = resolveVerifyCwd(args.cwd, projectDir, { env });
  if (!where.ok) return where.error;
  if (args.base !== undefined && (typeof args.base !== "string" || args.base.length > 200)) return "verify trust: base must be a ref or sha";
  if (args.mutate !== undefined && typeof args.mutate !== "boolean") return "verify trust: mutate must be true or false";
  let mode;
  try {
    mode = modeFor({ dir: where.dir, projectDir, session: null, env });
  } catch (e) {
    return scrub(e.message);
  }
  const lines = [];
  // Mutation only when asked; the budget is the agent's whatever the session's mode says.
  try {
    await trustMain({ cmd: "trust", cwd: where.dir, base: args.base || "HEAD", mutate: args.mutate === true, json: false }, { ...mode, budget: null }, { out: (l) => lines.push(l), env });
  } catch (e) {
    return scrub(`verify trust: ${e?.message ?? e}`);
  }
  return scrub(lines.join("\n"));
}

/** @returns {string} */
export function verifyStatusTool(args = {}, { projectDir, env = process.env } = {}) {
  const where = resolveVerifyCwd(args.cwd, projectDir, { env });
  if (!where.ok) return where.error;
  const s = sessionArg(args.session);
  if (!s.ok) return s.error;
  const session = s.session ?? (env.AD_SESSION_ID || env.CLAUDE_CODE_SESSION_ID || null);
  const given = args.cwd !== undefined && args.cwd !== null && args.cwd !== "";
  return scrub(verifyStatus(where.dir, { env, session, worktrees: !given }).text);
}
