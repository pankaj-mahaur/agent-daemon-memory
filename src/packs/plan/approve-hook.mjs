// The user's typed plan commands: `plan approve <code>` and `plan snooze` (plugin-packs-2 plan, 4.1 and 5.1; decision D5).
//
// This is the ONE place a plan approval is made. It is a user-only module (test/packs-seal-callers.test.mjs lists it): the prompt hook's
// typed-handler phase loads it (hooks/core/pack-typed.mjs), nothing agent-side imports it, and no tool has an approve action. What it
// takes before it signs anything:
//   - the prompt is the user's own typed text (the dispatcher's prompt source: not a subagent's, not a headless or scheduled prompt,
//     not a recorded cron or wakeup text),
//   - this process is not an agent's shell (AD_TOOL_SHELL): a `claude -p "..."` an agent starts inherits that marker and is refused,
//   - the line is exactly `approve <code>`: 10 or more hex digits of the plan's KEYED code (an HMAC of the plan's full hash under the agent key,
//     shown as abcde-12345), so the code cannot be ground offline the way a 32-bit hash prefix can; it is recomputed from THIS session's current
//     plan as it is now (a stale code, an old version's or another plan's is refused, and the current one is named),
//   - (not a refusal) a second agent above this session only adds a warning line to the user's reply (plan/ancestry.mjs),
//   - the packs are on.
// The reply the user sees echoes the title and the counts of steps, files and acceptance items, so a plan swapped after they read it shows.
// Then it signs {plan, project, hash, session, by: "user", at} with the user's key (purpose plan-approve) and stores it in the plan.
// There is no dialog code: the line itself is the user's word (the hook sees what the user typed; the model cannot write a user prompt).
//
// Any other plan verb (submit, status) is the model's work through the plan skill and tools; the handler claims those prompts too, so
// a typed plan command is never captured or extracted as a correction, and answers nothing for them.

import { agentShell } from "../../memory/gate-env.mjs";
import { adRoot } from "../../ad-root.mjs";
import { PRODUCT } from "../../product.mjs";
import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "../../security/user-seal.mjs";
import { packProjectKey } from "../project-key.mjs";
import { packSetting } from "../settings.mjs";
import { CODE_RE, WAIVER_WORD, approveRequest, parsePlanCommand } from "./command.mjs";
import { reviewState } from "./review.mjs";
import { readMode } from "../../work-mode-core.mjs";
import { approvalState, planCode } from "./approval.mjs";
import { agentAbove } from "./ancestry.mjs";
import { cleanLine, formatCode, hashOf, progress } from "./model.mjs";
import { lintPlan } from "./lint.mjs";
import { statusScreen } from "./render.mjs";
import { currentPlan, readPlan, writePlan } from "./store.mjs";
import { markStatusShown, snoozeSession, statusShownRecently, validSession, writePlanPointer } from "./session.mjs";

const NAME = PRODUCT.displayName;
/** A second hook entry running the same typed prompt sees the approval just made: it stays quiet inside this window. */
export const DUPLICATE_MS = 30_000;

/**
 * Sign and store the approval of the session's current plan, when `prefix` is a prefix of its current hash.
 * → { ok: true, record, hash, already? } | { ok: false, why: "no-plan"|"mismatch"|"changed"|"needs-review", current? }
 * The caller has already checked who is asking (typed, not an agent shell): this does the plan side.
 * `needReview` (plan-only mode on Claude Code, PL2): the plan needs a verified review round of its CURRENT hash, unless `waiver` (the user
 * typed `approve <code> no-review`), which is then recorded: in the sealed approval (`waived: true`) and as the record's `waiver`.
 */
export function approvePlan({ root, project, session, prefix, needReview = false, waiver = false, now = Date.now() }) {
  // (an empty or short prefix would match every code: the typed line takes 10 or more hex digits, and so does this)
  if (typeof prefix !== "string" || !CODE_RE.test(prefix)) return { ok: false, why: "mismatch", current: null };
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = currentPlan(root, project, session, { adopt: true, now });
    if (!cur) return { ok: false, why: "no-plan" };
    const rec = cur.record;
    const hash = hashOf(rec);
    // The code is a keyed code of the plan's CURRENT full hash (approval.mjs planCode): worked out here from the plan as it is, never read from the record.
    const code = planCode(root, hash);
    if (!code || !code.startsWith(prefix)) return { ok: false, why: "mismatch", current: formatCode(code) || null };
    const state = approvalState(rec, { root, project });
    if (state.state === "approved") return { ok: true, record: rec, hash, code, already: true, approvedAt: state.approval.at };
    if (needReview && !waiver && reviewState(rec, { root, project }).matching.length === 0) return { ok: false, why: "needs-review", current: formatCode(code) };
    ensureSealKey(root);
    const approval = sealRecord({ plan: rec.id, project, hash, session, by: "user", at: now, ...(waiver ? { waived: true } : {}) }, SEAL_PURPOSE.planApprove, { root });
    // Look again right before writing: an amend that landed meanwhile changed the plan, and the approval is for what the user saw.
    const again = readPlan(root, project, rec.id);
    if (!again || again.updated !== rec.updated || hashOf(again) !== hash) continue;
    const next = { ...again, approval, waiver: waiver ? { by: "user", at: now } : null, updated: now };
    writePlan(root, project, next);
    writePlanPointer(root, session, { planId: rec.id, project }, now);
    return { ok: true, record: next, hash, code };
  }
  return { ok: false, why: "changed" };
}

/** A reply: `systemMessage` is for the user alone; `context` (what the model is told) never carries the approve code or plan text. */
const say = (line, context) => ({ systemMessage: `${NAME}: ${line}`, ...(context ? { context } : {}) });
const REFUSED = "The user's plan command was refused or changed nothing (the user was told why).";

/**
 * The prompt hook's typed handler for the plan command (hooks/core/pack-typed.mjs). `ctx` is the dispatcher's: { input, host, source, projectDir }.
 * → { systemMessage, context } for approve and snooze; { block } for status (the prompt is blocked and the text goes to the user alone); null for
 * the other verbs (claimed, nothing to say).
 */
export async function typedPlan(ctx, { chain } = {}) {
  const input = ctx.input ?? {};
  const cmd = parsePlanCommand(String(input.prompt ?? ""), ctx.host);
  if (!cmd || !["approve", "snooze", "status", ""].includes(cmd.verb)) return null;
  const env = process.env;
  // First, before anything is read: an agent's shell never approves.
  if (cmd.verb === "approve" && agentShell(env)) return say("plan approve refused: this came from an agent's shell. Only a line you type yourself approves a plan.", REFUSED);
  const status = cmd.verb === "status" || cmd.verb === "";
  // (status is read-only: a prompt it cannot answer for the user goes on to the model, whose skill says to point at `packs plan`)
  if (packSetting("packs.enabled", { env }) === "off") return status ? null : say("the packs are off (packs.enabled=off), so nothing was changed.", REFUSED);
  if (ctx.source?.typed !== true) return status ? null : say(`plan ${cmd.verb} refused: it was not typed by you (a scheduled, background or headless prompt can't ${cmd.verb} a plan).`, REFUSED);
  const session = input.session_id;
  if (!validSession(session)) return status ? null : say(`plan ${cmd.verb} refused: this prompt carries no session id.`, REFUSED);
  const root = adRoot({ env });
  if (status) return statusReply({ root, session, input, ctx, env });
  if (cmd.verb === "snooze") {
    snoozeSession(root, session);
    return say("plan nudges are snoozed for this session.", "plan nudges are snoozed for this session (the user typed it).");
  }
  const req = approveRequest(cmd);
  if (!req) return say(`plan approve takes the plan's approve code, as one line: ${typedForm(ctx.host)} approve <the code the plan shows, like abcde-12345> (add ${WAIVER_WORD} to approve without a review).`);
  const prefix = req.code;
  // Plan-only mode on Claude Code (PL2): the plan needs a review round of this version first, or the typed waiver. A corrupt mode record
  // reads as plan-only (fail safe: the waiver is always there). Codex has no reviewers, so it never needs a round.
  const needReview = ctx.host === "claude" && planOnly(session, root);
  // A warning, never a refusal: another agent process above this session may be driving this terminal (a pty an agent types into reads like you).
  // The chain check can be dodged (a detached multiplexer drops the outer agent from it) and can flag a real user whose multiplexer server was first
  // started inside an agent session, so it only adds a line to the user-only reply.
  const warn = agentAbove({ chain }) ? " Note: an agent process runs above this session and may be driving this terminal; if that was not you typing, void it by amending the plan or run `packs plan` to check." : "";
  const cwd = String(input.cwd || ctx.projectDir?.(input, ctx.host) || process.cwd());
  const project = packProjectKey(cwd, { create: false, env });
  if (!project) return say("plan approve: this folder has no plan.", REFUSED);
  let r;
  try {
    r = approvePlan({ root, project, session, prefix, needReview, waiver: req.waiver });
  } catch (e) {
    return say(`plan approve could not store the approval (${cleanLine(e?.message).slice(0, 100)}). Nothing was approved.`, REFUSED);
  }
  if (!r.ok) {
    if (r.why === "mismatch" && !r.current) return say("plan approve: that is not a plan code.", REFUSED);
    if (r.why === "needs-review") return say(`plan approve: this session is in plan-only mode, and this version of the plan has no review round yet. Ask the agent to review it (the plan-review skill), or approve without a review: ${typedForm(ctx.host)} approve ${r.current} ${WAIVER_WORD}. Nothing was approved.`, REFUSED);
    if (r.why === "no-plan") return say("plan approve: this session has no open plan. Nothing was approved.", REFUSED);
    // (the current code is in the user-only message: the model is never told it)
    if (r.why === "mismatch") return say(`plan approve: that code is not this session's current plan${r.current ? (ctx.host === "codex" ? " (run `packs plan` to see the current code)" : ` (its code is ${r.current})`) : ""}. Nothing was approved. Plans change as they are amended: ${ctx.host === "codex" ? "run `packs plan` in your terminal" : "check the plan with the status command"} and type the current code.`, REFUSED);
    return say("plan approve: the plan changed while it was being approved. Nothing was approved; check the plan and approve again.", REFUSED);
  }
  const h = formatCode(r.code);
  if (r.already) {
    if (Math.abs(Date.now() - Number(r.approvedAt)) < DUPLICATE_MS) return null;
    return say(`plan ${h} is already approved.`, "The user's plan is already approved.");
  }
  // What was approved, in the user's own terminal line: the title and the counts, so a plan swapped after the user read it is visible.
  const title = cleanLine(r.record.title).slice(0, 60);
  const counts = `${progress(r.record).total} steps, ${(r.record.files ?? []).length} files, ${(r.record.acceptance ?? []).length} acceptance items`;
  const waived = req.waiver ? " The review was waived (you typed no-review); that is recorded." : "";
  return say(`plan ${h} approved: "${title}" (${counts}).${waived} The approval holds until its title, goal, files, checklist or acceptance change.${warn}`, `The user approved the plan by typing the approve line (the plan's text and code are not repeated here). The approval is void if the plan's title, goal, files, checklist or acceptance are amended.`);
}

/** Is this session in plan-only mode? A corrupt mode record counts as yes (fail safe); no record is no. */
export function planOnly(session, root) {
  try {
    const m = readMode(session, { root });
    return m.corrupt || m.modes.includes("plan-only");
  } catch {
    return true;
  }
}

const typedForm = (host) => (host === "codex" ? `$${PRODUCT.package}-plan` : `/${PRODUCT.plugin}:plan`);

/**
 * `plan status`: the plan for the user alone. On Claude Code the prompt is blocked and the text is the block's reason, which is shown to the user and
 * not given to the model. On Codex nobody has verified that a block reason stays out of the model's context, so there the reply carries no plan and no
 * code at all: a user-only line that says to run `packs plan` in the terminal. A second entry running the same prompt (a mixed install) shows the
 * screen once: the same screen inside DUPLICATE_MS is not shown again.
 */
function statusReply({ root, session, input, ctx, env }) {
  if (ctx.host === "codex") return say("run `packs plan` in your terminal to see the plan and its approve code (the code is shown there, not in the chat).", "The user asked for the plan's status; they were told to run `packs plan` in their terminal.");
  const cwd = String(input.cwd || ctx.projectDir?.(input, ctx.host) || process.cwd());
  const project = packProjectKey(cwd, { create: false, env });
  const cur = project ? currentPlan(root, project, session, { adopt: true }) : null;
  const text = cur
    ? `${statusScreen(cur.record, approvalState(cur.record, { root, project }), lintPlan(cur.record, { cwd }))}${cur.via === "adopted" ? "\n(a plan from an earlier session in this project)" : ""}`
    : `${NAME}: plan: this session and project have no open plan yet. The agent writes one before a big change.`;
  if (statusShownRecently(root, session, text, { windowMs: DUPLICATE_MS })) return null;
  markStatusShown(root, session, text);
  return { block: text };
}
