// The user's typed plan commands: `plan approve <hash8>` and `plan snooze` (plugin-packs-2 plan, 4.1 and 5.1; decision D5).
//
// This is the ONE place a plan approval is made. It is a user-only module (test/packs-seal-callers.test.mjs lists it): the prompt hook's
// typed-handler phase loads it (hooks/core/pack-typed.mjs), nothing agent-side imports it, and no tool has an approve action. What it
// takes before it signs anything:
//   - the prompt is the user's own typed text (the dispatcher's prompt source: not a subagent's, not a headless or scheduled prompt,
//     not a recorded cron or wakeup text),
//   - this process is not an agent's shell (AD_TOOL_SHELL): a `claude -p "..."` an agent starts inherits that marker and is refused,
//   - the line is exactly `approve <hash>` with 8 or more hex digits, and the hash is a prefix of the hash of THIS session's current
//     plan, recomputed from the plan's fields (a stale or someone else's hash is refused, and the current one is named),
//   - the packs are on.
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
import { HASH_PREFIX, approveHash, parsePlanCommand } from "./command.mjs";
import { approvalState } from "./approval.mjs";
import { cleanLine, hash8, hashOf } from "./model.mjs";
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
  // (an empty or short prefix would match every hash: the typed line takes 8 or more hex digits, and so does this)
  if (typeof prefix !== "string" || !HASH_PREFIX.test(prefix)) return { ok: false, why: "mismatch", current: null };
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = currentPlan(root, project, session, { adopt: true, now });
    if (!cur) return { ok: false, why: "no-plan" };
    const rec = cur.record;
    const hash = hashOf(rec);
    if (!hash.startsWith(prefix)) return { ok: false, why: "mismatch", current: hash8(hash) };
    const state = approvalState(rec, { root, project });
    if (state.state === "approved") return { ok: true, record: rec, hash, already: true, approvedAt: state.approval.at };
    ensureSealKey(root);
    const approval = sealRecord({ plan: rec.id, project, hash, session, by: "user", at: now }, SEAL_PURPOSE.planApprove, { root });
    // Look again right before writing: an amend that landed meanwhile changed the plan, and the approval is for what the user saw.
    const again = readPlan(root, project, rec.id);
    if (!again || again.updated !== rec.updated || hashOf(again) !== hash) continue;
    const next = { ...again, approval, waiver: null, updated: now };
    writePlan(root, project, next);
    writePlanPointer(root, session, { planId: rec.id, project }, now);
    return { ok: true, record: next, hash };
  }
  return { ok: false, why: "changed" };
}

const say = (line, context = line) => ({ systemMessage: `${NAME}: ${line}`, context });

/**
 * The prompt hook's typed handler for the plan command (hooks/core/pack-typed.mjs). `ctx` is the dispatcher's: { input, host, source, projectDir }.
 * → { systemMessage, context } for approve and snooze; null for the other verbs (claimed, nothing to say).
 */
export async function typedPlan(ctx) {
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
  const prefix = approveHash(cmd);
  if (!prefix) return say(`plan approve takes the plan's hash, as one line: ${typedForm(ctx.host)} approve <the 8 characters the plan shows>.`);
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
    if (r.why === "mismatch") return say(`plan approve: that hash is not this session's current plan (its hash is ${r.current}). Nothing was approved. Plans change as they are amended: check the plan and type the current hash.`);
    return say("plan approve: the plan changed while it was being approved. Nothing was approved; check the plan and approve again.");
  }
  const h = hash8(r.hash);
  if (r.already) {
    if (Math.abs(Date.now() - Number(r.approvedAt)) < DUPLICATE_MS) return null;
    return say(`plan ${h} is already approved.`);
  }
  const title = cleanLine(r.record.title).slice(0, 60);
  return say(`plan ${h} approved: ${title}. The approval holds until its title, goal, files, checklist or acceptance change.`, `The user approved plan ${h} by typing the approve line (the plan's text is not repeated here). The approval is void if the plan's title, goal, files, checklist or acceptance are amended.`);
}

const typedForm = (host) => (host === "codex" ? `$${PRODUCT.package}-plan` : `/${PRODUCT.plugin}:plan`);
