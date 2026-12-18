// The plan pack's tool handlers (plugin-packs-2 plan, 3.6 and 4.1). Agent-side: the MCP server runs them. They write records through
// plan/store.mjs (the agent seal) and can neither make nor remove an approval: a hashed amend voids one by dropping it from the record,
// and only the user's typed line (plan/approve-hook.mjs) makes one.
//
//   planGetTool(args, ctx)    ctx = { cwd, root, env, meta, serverStart }  → text
//   planWriteTool(args, ctx)  → text; a refusal is text too (the tool answers, it does not throw)
//
// plan_write needs the session id (spike S4): without one it writes nothing and says so. plan_get without one shows the project's newest open plan.

import { adRoot } from "../../ad-root.mjs";
import { PRODUCT } from "../../product.mjs";
import { packProjectKey } from "../project-key.mjs";
import { packSetting } from "../settings.mjs";
import { PlanInvalid } from "./model.mjs";
import { lintPlan } from "./lint.mjs";
import { approvalState } from "./approval.mjs";
import { planView } from "./render.mjs";
import { resolveSession } from "./session.mjs";
import { PlanRefused, amendPlan, currentPlan, submitPlan } from "./store.mjs";
import { MAX_ROUNDS, blocking, recordRound, reviewLine, reviewState } from "./review.mjs";
import { wrapUntrusted } from "../untrusted.mjs";

const OUTCOME = {
  clean: "No blocking finding: the review is done. Tell the user the plan was reviewed and can be approved.",
  revise: `Blocking findings: fix the plan (plan_write amend), then run the two reviewers once more and record round 2. That is the last round (at most ${MAX_ROUNDS}).`,
  escalated: "Round 2 still has blocking findings: stop. Give the user the open findings and let them decide (amend, approve, or drop the plan). Do not run a third round.",
};

const NO_SESSION = `plan_write: this host gave the server no session id, so a plan can't be tied to this session. Nothing was written. Use the typed command (/${PRODUCT.plugin}:plan on Claude Code, $${PRODUCT.package}-plan on Codex) from a host that sends one, or tell the user the plan in plain words.`;
const OFF = "the plan pack is off (packs.enabled=off); nothing was written or read.";

function setup(ctx, { create }) {
  const env = ctx.env ?? process.env;
  if (packSetting("packs.enabled", { env }) === "off") return { text: OFF };
  const root = ctx.root ?? adRoot({ env });
  const cwd = ctx.cwd;
  if (!cwd) return { text: "no project folder is bound to this server, so there is no plan to read or write." };
  const project = packProjectKey(cwd, { create, env });
  if (!project) return create ? { text: "this folder has no project key (the project registry is not usable), so a plan can't be stored." } : { project: null, root, env, cwd };
  return { project, root, env, cwd };
}

export async function planGetTool(args = {}, ctx = {}) {
  const s = setup(ctx, { create: false });
  if (s.text) return `plan_get: ${s.text}`;
  if (!s.project) return "No plan for this project yet. Write one with plan_write before a big change.";
  const sess = resolveSession({ meta: ctx.meta, env: s.env, root: s.root, project: s.project, serverStart: ctx.serverStart });
  const cur = currentPlan(s.root, s.project, sess.session, { adopt: true });
  if (!cur) return "No open plan for this session or project. Write one with plan_write before a big change.";
  const state = approvalState(cur.record, { root: s.root, project: s.project });
  const lint = lintPlan(cur.record, { cwd: s.cwd });
  const header = cur.via === "adopted" ? "(from an earlier session in this project)" : "";
  const review = reviewLine(reviewState(cur.record, { root: s.root, project: s.project }));
  return [planView(cur.record, state, args.view === "check" || lint.findings.length ? lint : null, { header }), review].filter(Boolean).join("\n");
}

export async function planWriteTool(args = {}, ctx = {}) {
  const s = setup(ctx, { create: true });
  if (s.text) return `plan_write: ${s.text}`;
  const sess = resolveSession({ meta: ctx.meta, env: s.env, root: s.root, project: s.project, serverStart: ctx.serverStart });
  if (!sess.session) return NO_SESSION;
  try {
    const base = { root: s.root, project: s.project, session: sess.session, cwd: s.cwd, input: args };
    if (args.action === "submit") {
      const r = submitPlan(base);
      const state = approvalState(r.record, { root: s.root, project: s.project });
      return ["Plan recorded.", planView(r.record, state, r.lint.findings.length ? r.lint : null), "Tell the user the plan is written and that they can read it and approve it with the plan status command; then wait for them. Do not tell them it is approved, and do not repeat any code."].join("\n");
    }
    if (args.action === "amend") {
      const r = amendPlan(base);
      const state = approvalState(r.record, { root: s.root, project: s.project });
      const note = r.hashChanged ? (r.hadApproval ? "Plan amended. What the user approved changed, so the approval is void: they need to approve this version." : "Plan amended.") : "Plan updated (ticks, notes and risks only: the approval, if any, still holds).";
      return [note, planView(r.record, state, r.lint.findings.length ? r.lint : null)].join("\n");
    }
    if (args.action === "review_record") {
      const r = recordRound({ root: s.root, project: s.project, session: sess.session, findings: args.findings ?? [] });
      const open = blocking(r.round.findings);
      const shown = Object.fromEntries(r.round.findings.map((f, i) => [`finding_${i + 1}`, `${f.lens} ${f.sev}${f.resolved ? " (resolved)" : ""}: ${f.text}`]));
      return [`Review round ${r.round.n} of ${MAX_ROUNDS} recorded: ${r.round.findings.length} finding${r.round.findings.length === 1 ? "" : "s"}, ${open.length} blocking. Outcome: ${r.outcome}.`, r.round.findings.length ? wrapUntrusted("reviewer", shown, { origin: "agent", maxChars: 5000, perField: 260 }) : "", OUTCOME[r.outcome]].filter(Boolean).join("\n");
    }
    return "plan_write: action is submit, amend or review_record. There is no action that approves a plan: the user does that by typing a line.";
  } catch (e) {
    if (e instanceof PlanInvalid || e instanceof PlanRefused) return `plan_write: ${e.message}`;
    return `plan_write: the plan could not be stored (${String(e?.message ?? e).slice(0, 120)}).`;
  }
}
