// The trigger regression gate on a change to an existing skill (packs-2 plan 4.4, E2): an augment row over the skill kinds that
//   resolve      at submit: runs the simulator on the skill as it is and as the change would leave it, REFUSES a regression, and
//                stamps the report (counts and ids, no prompt text) into the proposal, where the record's signature covers it
//   beforeApply  at apply: recomputes the same report from the skill file and the eval sets as they are NOW, and refuses on a regression.
//                The stored report is never trusted: it is a record of what submit saw, and a forged or stale one changes nothing
//   afterApply   adds the stored result to the line the user sees
//
// A new skill has no "before", so only a change (skill-update, skill-lesson, and a new skill the dedup rewrote into an edit) is judged.
// STATED LIMIT: the simulator is a lexical proxy, not the host's real triggering (regress.mjs). With the packs off the gate is off too.
// Synchronous, Node-only, no model, no network. Loaded by the kind registry: it imports only leaf modules.

import fs from "node:fs";
import path from "node:path";
import { applyEdits } from "../../wrapup/diff.mjs";
import { metaOfText, skillMetas } from "../skill-index.mjs";
import { packSetting } from "../settings.mjs";
import { skillTokens } from "../trigger-score.mjs";
import { effectiveSet, evalContext, otherSets } from "./evalset.mjs";
import { regress } from "./regress.mjs";

const CHANGE_KINDS = Object.freeze(["skill-update", "skill-lesson"]);
const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });
const realOf = (f) => {
  try {
    return fs.realpathSync(f);
  } catch {
    return path.resolve(String(f));
  }
};

/** The skill's text and its file, from the inventory the submit step read (or by scanning the skill folders at apply). */
function targetFile({ cwd, env, p, inv }) {
  const hit = (inv ?? []).find((x) => x.name === p.target && (!p.scope || x.scope === p.scope)) ?? (inv ?? []).find((x) => x.name === p.target);
  if (hit?.file) return hit.file;
  return skillMetas({ cwd, env }).find((m) => m.name === p.target && (!p.scope || m.scope === p.scope))?.file ?? null;
}

const tokensOf = (text, name) => {
  const m = metaOfText(text, name);
  return skillTokens({ name: m.name, description: m.description, whenToUse: m.whenToUse, triggers: m.triggers });
};

/**
 * The gate report for one change: the skill as it is (`base`) against the skill as the change leaves it (`result`).
 * → the regress report, or null when the packs are off or no judgement can be made (the caller does not refuse on null).
 */
export function gateReport({ cwd, env = process.env, name, file, base, result }) {
  if (packSetting("packs.enabled", { env }) === "off") return null;
  const { root, projectKey, mode } = evalContext({ cwd, env });
  const here = realOf(file);
  const metas = skillMetas({ cwd, env });
  // The skill itself (by file) and any skill of the same name in another folder are not "other" skills.
  const others = metas.filter((m) => realOf(m.file) !== here && m.name !== name);
  const before = metaOfText(base, name);
  const beforeMeta = { ...before, tokens: tokensOf(base, name) };
  const { cases } = effectiveSet({ root, projectKey, meta: beforeMeta, others, mode });
  return regress({ name, cases, before: beforeMeta.tokens, after: tokensOf(result, name), others: otherSets({ root, projectKey, others, mode }) });
}

/** The changed text a proposal would leave, or null when it cannot be worked out (other checks already judge that). */
function leaves(base, p) {
  const e = applyEdits(base, { edits: p.edits ?? [], append: p.append ?? "" });
  return e.ok ? e.text : null;
}

function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  if (!CHANGE_KINDS.includes(p.kind)) return null;
  const file = targetFile({ cwd: ctx.cwd, env: ctx.env, p, inv: ctx.inv });
  if (!file) return null;
  let base;
  try {
    base = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const result = leaves(base, p);
  if (result === null) return null;
  const report = gateReport({ cwd: ctx.cwd, env: ctx.env, name: p.target, file, base, result });
  if (!report) return null;
  if (!report.ok) return refuse(`the trigger check refuses this change: ${report.why}`);
  return { ok: true, stamp: { gate: report } };
}

/** At apply: the same judgement on the files as they are now. A throw is a refusal (the gate fails closed: the user can ask again). */
function beforeApply(ctx) {
  const p = ctx.p;
  if (!CHANGE_KINDS.includes(p.kind)) return null;
  const file = targetFile({ cwd: ctx.cwd, env: ctx.env, p, inv: null });
  if (!file) return null;
  let base;
  try {
    base = fs.readFileSync(file, "utf8");
  } catch {
    return null; // the apply itself reports a skill that is gone
  }
  const result = leaves(base, p);
  if (result === null) return null; // the apply itself reports edits that no longer fit
  const report = gateReport({ cwd: ctx.cwd, env: ctx.env, name: p.target, file, base, result });
  if (report && !report.ok) return refuse(`the trigger check refuses this change now: ${report.why}`);
  return null;
}

function afterApply(ctx) {
  const g = ctx.p?.gate;
  if (!g || g.ok !== true || typeof g.before?.test !== "string") return null;
  return { ok: true, text: `Trigger check (a word-overlap proxy): test cases ${g.before.test} before, ${g.after.test} after.` };
}

export const gateKind = Object.freeze({ augment: Object.freeze(["skill-update", "skill-lesson", "skill-new"]), resolve, beforeApply, afterApply });
