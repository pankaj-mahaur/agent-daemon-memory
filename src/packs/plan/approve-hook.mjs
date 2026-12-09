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
//   - no second agent runs above this session (an agent that started it in a pty: plan/ancestry.mjs),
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
import { CODE_RE, approveCode, parsePlanCommand } from "./command.mjs";
import { approvalState, planCode } from "./approval.mjs";
import { agentAbove } from "./ancestry.mjs";
import { cleanLine, formatCode, hashOf, progress } from "./model.mjs";
import { currentPlan, readPlan, writePlan } from "./store.mjs";
import { snoozeSession, validSession, writePlanPointer } from "./session.mjs";

const NAME = PRODUCT.displayName;
/** A second hook entry running the same typed prompt sees the approval just made: it stays quiet inside this window. */
export const DUPLICATE_MS = 30_000;

/**
 * Sign and store the approval of the session's current plan, when `prefix` is a prefix of its current hash.
 * → { ok: true, record, hash, already? } | { ok: false, why: "no-plan"|"mismatch"|"changed", current? }
 * The caller has already checked who is asking (typed, not an agent shell): this does the plan side.
 */
export function approvePlan({ root, project, session, prefix, now = Date.now() }) {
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
    ensureSealKey(root);
    const approval = sealRecord({ plan: rec.id, project, hash, session, by: "user", at: now }, SEAL_PURPOSE.planApprove, { root });
    // Look again right before writing: an amend that landed meanwhile changed the plan, and the approval is for what the user saw.
    const again = readPlan(root, project, rec.id);
    if (!again || again.updated !== rec.updated || hashOf(again) !== hash) continue;
    const next = { ...again, approval, waiver: null, updated: now };
    writePlan(root, project, next);
    writePlanPointer(root, session, { planId: rec.id, project }, now);
    return { ok: true, record: next, hash, code };
  }
  return { ok: false, why: "changed" };
}

const say = (line, context = line) => ({ systemMessage: `${NAME}: ${line}`, context });

/**
 * The prompt hook's typed handler for the plan command (hooks/core/pack-typed.mjs). `ctx` is the dispatcher's: { input, host, source, projectDir }.
 * → { systemMessage, context } for approve and snooze; null for the other verbs (claimed, nothing to say).
 */
export async function typedPlan(ctx, { chain } = {}) {
  const input = ctx.input ?? {};
  const cmd = parsePlanCommand(String(input.prompt ?? ""), ctx.host);
  if (!cmd || (cmd.verb !== "approve" && cmd.verb !== "snooze")) return null;
  const env = process.env;
  // First, before anything is read: an agent's shell never approves.
  if (cmd.verb === "approve" && agentShell(env)) return say("plan approve refused: this came from an agent's shell. Only a line you type yourself approves a plan.");
  if (packSetting("packs.enabled", { env }) === "off") return say("the packs are off (packs.enabled=off), so nothing was changed.");
  if (ctx.source?.typed !== true) return say(`plan ${cmd.verb} refused: it was not typed by you (a scheduled, background or headless prompt can't ${cmd.verb} a plan).`);
  const session = input.session_id;
  if (!validSession(session)) return say(`plan ${cmd.verb} refused: this prompt carries no session id.`);
  const root = adRoot({ env });
  if (cmd.verb === "snooze") {
    snoozeSession(root, session);
    return say("plan nudges are snoozed for this session.", "plan nudges are snoozed for this session (the user typed it).");
  }
  const prefix = approveCode(cmd);
  if (!prefix) return say(`plan approve takes the plan's approve code, as one line: ${typedForm(ctx.host)} approve <the code the plan shows, like abcde-12345>.`);
  // A second agent above this one (an agent that started this session in a pty) is not you typing.
  if (agentAbove({ chain })) return say("plan approve refused: another agent is running above this session, so this line may not be yours. Type it in a terminal you opened yourself.");
  const cwd = String(input.cwd || ctx.projectDir?.(input, ctx.host) || process.cwd());
  const project = packProjectKey(cwd, { create: false, env });
  if (!project) return say("plan approve: this folder has no plan.");
  let r;
  try {
    r = approvePlan({ root, project, session, prefix });
  } catch (e) {
    return say(`plan approve could not store the approval (${cleanLine(e?.message).slice(0, 100)}). Nothing was approved.`);
  }
  if (!r.ok) {
    if (r.why === "mismatch" && !r.current) return say("plan approve: that is not a plan hash.");
    if (r.why === "no-plan") return say("plan approve: this session has no open plan. Nothing was approved.");
    if (r.why === "mismatch") return say(`plan approve: that code is not this session's current plan${r.current ? ` (its code is ${r.current})` : ""}. Nothing was approved. Plans change as they are amended: check the plan and type the current code.`);
    return say("plan approve: the plan changed while it was being approved. Nothing was approved; check the plan and approve again.");
  }
  const h = formatCode(r.code);
  if (r.already) {
    if (Math.abs(Date.now() - Number(r.approvedAt)) < DUPLICATE_MS) return null;
    return say(`plan ${h} is already approved.`);
  }
  // What was approved, in the user's own terminal line: the title and the counts, so a plan swapped after the user read it is visible.
  const title = cleanLine(r.record.title).slice(0, 60);
  const counts = `${progress(r.record).total} steps, ${(r.record.files ?? []).length} files, ${(r.record.acceptance ?? []).length} acceptance items`;
  return say(`plan ${h} approved: "${title}" (${counts}). The approval holds until its title, goal, files, checklist or acceptance change.`, `The user approved plan ${h} by typing the approve line (the plan's text is not repeated here). The approval is void if the plan's title, goal, files, checklist or acceptance are amended.`);
}

const typedForm = (host) => (host === "codex" ? `$${PRODUCT.package}-plan` : `/${PRODUCT.plugin}:plan`);
