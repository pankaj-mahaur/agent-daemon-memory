// What a wrap-up may add to the skill listing, and how fast (packs-2 plan 4.4, E3). One augment row over `skill-new`:
//
//   dedupe       a new-skill draft whose own trigger phrases already fire an existing skill (project or user) is an edit of that skill, not a new
//                one: the wrap-up resolver rewrites it into a skill-update, which then goes through the trigger gate (gate.mjs). The 0.70
//                UPDATE_AT overlap rule stays as it is; this adds the trigger test beside it
//   resolve      at submit: refuse a new skill that would break the generated-skill listing budget or the weekly cap
//   beforeApply  at apply: the same two checks again, on what is there now (the authoritative ones)
//
// GENERATED skills are the ones this wrap-up created: an applied `skill-new` proposal still present in the skill folders (retire or undo one and
// its room comes back). They share a combined 1,500-character LISTING budget: the characters of name + description + when_to_use a host puts in
// the model's context. With the 5,000 of the plugin's own model-invocable skills that is 6,500, under the other host's roughly 8k (test/skill-listing-budget).
// At most 3 new skills are APPLIED in any 7 days. The 30-skill cap and `evolve.frozen[]` are cut (decision D12).
//
// Synchronous, Node-only, no model, no network. Loaded by the kind registry: leaf imports only. With the packs off, none of it applies.

import fs from "node:fs";
import { inventory } from "../../wrapup/skills.mjs";
import { DAY_MS, listJson, readJson, sub } from "../../wrapup/util.mjs";
import { metaOfText, skillMetas } from "../skill-index.mjs";
import { packSetting } from "../settings.mjs";
import { skillTokens } from "../trigger-score.mjs";
import { phrasesOf } from "./evalset.mjs";
import { fires } from "./regress.mjs";

/** The combined listing characters generated skills may take. */
export const GENERATED_LISTING_BUDGET = 1500;
/** The most new skills that may be applied in any 7 days. */
export const MAX_NEW_SKILLS_PER_WEEK = 3;
const WEEK_MS = 7 * DAY_MS;
/** A draft's trigger phrases fire a skill when at least this share of them (and at least one) do. */
export const DEDUPE_SHARE = 0.5;
const HEAD_BYTES = 12 * 1024;

const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });

/** The characters of a skill's entry in the host's listing: name + description + when_to_use (as test/skill-listing-budget counts them). */
export function listingChars(text, fallbackName = "") {
  const m = metaOfText(text, fallbackName);
  return m.name.length + m.description.length + m.whenToUse.length;
}

/** The stored proposals of this project, whatever their status (read directly: the store module is not loaded here). */
function stored(cwd) {
  try {
    return listJson(sub(cwd, "proposals")).map((f) => readJson(f)).filter(Boolean);
  } catch {
    return [];
  }
}

/** The skill-new proposals that were applied (so a skill this wrap-up created), whatever the time. */
const appliedNew = (cwd) => stored(cwd).filter((p) => p?.kind === "skill-new" && p.status === "applied" && typeof p.target === "string");

/** How many new skills were applied in the 7 days before `now`. */
export const newThisWeek = (cwd, now = Date.now()) => appliedNew(cwd).filter((p) => now - (Number(p.applied_at) || 0) < WEEK_MS && (Number(p.applied_at) || 0) <= now + DAY_MS).length;

/**
 * The generated skills still on disk, with their listing size: [{ name, scope, chars }]. A retired, undone or deleted one is not there. A skill
 * counts when an applied new-skill proposal made it IN THAT SCOPE (the apply records `applied_scope`); a record from before that (no scope
 * recorded) matches the name in either scope. A skill of the same name that the user wrote in the other scope is not counted.
 */
export function generatedSkills({ cwd, env }) {
  const made = appliedNew(cwd).map((p) => ({ name: p.target, scope: p.applied_scope === "project" || p.applied_scope === "user" ? p.applied_scope : null }));
  const out = [];
  const seen = new Set();
  for (const s of inventory(cwd, { env })) {
    if (!made.some((m) => m.name === s.name && (!m.scope || m.scope === s.scope)) || seen.has(`${s.scope}\0${s.name}`)) continue;
    seen.add(`${s.scope}\0${s.name}`);
    let head = "";
    try {
      const fd = fs.openSync(s.file, "r");
      try {
        const buf = Buffer.alloc(HEAD_BYTES);
        head = buf.toString("utf8", 0, fs.readSync(fd, buf, 0, HEAD_BYTES, 0));
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      continue;
    }
    out.push({ name: s.name, scope: s.scope, chars: listingChars(head, s.name) });
  }
  return out;
}

/**
 * Would applying this new-skill proposal break the weekly cap or the listing budget? → null, or the refusal text.
 * `p.body` is the skill's text (a draft that is already an edit is not judged here).
 */
export function budgetProblem({ cwd, env = process.env, p, now = Date.now() }) {
  if (p?.kind !== "skill-new") return null;
  if (packSetting("packs.enabled", { env }) === "off") return null;
  const week = newThisWeek(cwd, now);
  if (week >= MAX_NEW_SKILLS_PER_WEEK) return `at most ${MAX_NEW_SKILLS_PER_WEEK} new skills are added in a week and ${week} were already: wait, or edit an existing skill instead`;
  const mine = listingChars(String(p.body ?? ""), String(p.target ?? ""));
  const current = generatedSkills({ cwd, env });
  const used = current.reduce((n, s) => n + s.chars, 0);
  if (used + mine > GENERATED_LISTING_BUDGET) return `the skills made by the wrap-up share ${GENERATED_LISTING_BUDGET} characters of the skill listing (${used} used by ${current.length}, this one needs ${mine}): retire or merge one first`;
  return null;
}

/**
 * The dedupe check (see the top): the draft's trigger phrases against the project's and the user's skills, by the shared scorer.
 * → { name, scope, fired, of } for the skill that most of them fire (at least DEDUPE_SHARE of them), else null.
 */
function dedupe({ cwd, env, p, inv }) {
  if (packSetting("packs.enabled", { env }) === "off") return null;
  const draft = metaOfText(String(p.body ?? ""), String(p.target ?? ""));
  const queries = phrasesOf(draft);
  if (!queries.length) return null;
  const have = new Set((inv ?? []).map((s) => `${s.scope}\0${s.name}`));
  let best = null;
  for (const m of skillMetas({ cwd, env })) {
    if (!have.has(`${m.scope}\0${m.name}`)) continue; // only a skill a proposal can edit (project or user, named in the inventory)
    const tokens = skillTokens({ name: m.name, description: m.description, whenToUse: m.whenToUse, triggers: m.triggers });
    const fired = queries.filter((q) => fires(q, tokens)).length;
    if (fired > 0 && fired / queries.length >= DEDUPE_SHARE && (!best || fired > best.fired || (fired === best.fired && m.name < best.name))) best = { name: m.name, scope: m.scope, fired, of: queries.length };
  }
  return best;
}

function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  if (p.kind !== "skill-new") return null; // a draft the dedup turned into an edit adds no skill
  const why = budgetProblem({ cwd: ctx.cwd, env: ctx.env, p, now: Date.now() });
  return why ? refuse(why) : null;
}

function beforeApply(ctx) {
  const why = budgetProblem({ cwd: ctx.cwd, env: ctx.env, p: ctx.p, now: ctx.now ?? Date.now() });
  return why ? refuse(why) : null;
}

export const budgetKind = Object.freeze({ augment: Object.freeze(["skill-new"]), dedupe, resolve, beforeApply });
