// The evolve pack's wrap-up checks (packs-2 plan 4.4 and 5.11, E1L): one `augment` row over the skill kinds. An augment only judges (it may
// refuse, never change a proposal).
//
//   validate   a proposal that CITES a cluster id carries no power: no allowed-tools, hooks, scripts, inline shell, context, agent or shell
//              key, in any YAML spelling, no script file, and a new skill's front matter reads cleanly (powers.mjs). Refused here, not just
//              flagged. (One that cites none is the loop's ordinary one: the screen flags it, and a flagged proposal is never applied.)
//   resolve    a cited change to an existing skill is judged on the file it leaves (powers, shell, scripts and unreadable front matter it did
//              not have). A proposal that CITES a cluster id (`ev-` and eight hex digits: provenance.mjs) must cite only clusters the last brief SHOWED
//              (evidence-store.mjs, at most a day old), one of them; at most 2 count for a session whatever their status; a new skill carries
//              its provenance front matter and a `version`; a change leaves a higher `version`, the cluster and the evidence's counts in the
//              front matter of the result; a lesson names the cluster in its text
//   afterApply tells the user what the provenance says, for the id the evidence confirms
//
// Synchronous on purpose (the wrap-up calls these in line), Node-only, no model, no network. This file is loaded by the kind registry, so it
// imports only leaf modules: no wrapup store, schema or screen (a static import of those would be a cycle at start-up).

import fs from "node:fs";
import { applyEdits } from "../../wrapup/diff.mjs";
import { listJson, readJson, sub } from "../../wrapup/util.mjs";
import { readEvidence } from "./evidence-store.mjs";
import { citedIds, newSkillProblem, provenanceNote, updateProblem } from "./provenance.mjs";
import { powerProblem, resultProblem } from "./powers.mjs";
import { gateKind } from "./gate.mjs";
import { budgetKind } from "./budget.mjs";
import { researchKind } from "./research.mjs";
import { retireKind } from "./retire.mjs";

/** At most this many evolve-origin proposals count for one session (inside the wrap-up's non-learning cap of 3), whatever their status. */
export const MAX_EVOLVE_PER_SESSION = 2;
export const SKILL_KINDS = Object.freeze(["skill-new", "skill-update", "skill-lesson"]);
/** The evidence a proposal may rest on is the last brief's: older than this it is stale (a new brief makes it again). */
export const EVIDENCE_FRESH_MS = 24 * 3600_000;

const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });

/** Every proposal the wrap-up store keeps, whatever its status (read directly: the store module is not loaded here). */
function everything(cwd) {
  try {
    return listJson(sub(cwd, "proposals")).map((f) => readJson(f)).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * validate(p): a frozen copy of the cleaned proposal. A proposal that cites a cluster is held to the no-power rule here (refused). One that cites
 * none keeps the wrap-up loop's own behaviour, which the kind differential test pins: it is stored FLAGGED by the screen (which now judges a
 * change on the file it leaves too), and a flagged proposal can never be applied.
 */
function validate(p) {
  if (!citedIds(p).length) return null;
  const bad = powerProblem(p);
  return bad ? refuse(bad) : null;
}

/** The target skill's current text from the inventory the submit step already read, or null. */
function baseTextOf(ctx, p) {
  try {
    const file = ctx.inv?.find((x) => x.name === p.target)?.file;
    return file ? fs.readFileSync(file, "utf8") : null;
  } catch {
    return null;
  }
}

/** resolve(ctx, r): ctx has the folder and the (frozen) proposal; r is the resolved result. */
function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  const cited = citedIds(p).length > 0;
  // A change to an existing skill is judged on the file it leaves (for a cited one: refused here; an uncited one is flagged by the screen).
  let base = null;
  let result = null;
  if (p.kind === "skill-update" || p.kind === "skill-lesson") {
    base = baseTextOf(ctx, p);
    if (base !== null) {
      const e = applyEdits(base, { edits: p.edits ?? [], append: p.append ?? "" });
      if (e.ok) result = e.text;
    }
    // A cited change whose target cannot be read, or whose edits do not apply, is not judged on nothing: it is refused.
    if (cited && (base === null || result === null)) return refuse("the change cannot be read against the skill's current text");
    if (cited) {
      const bad = resultProblem(base, result);
      if (bad) return refuse(bad);
    }
  }
  if (!cited) return null;
  const bad = powerProblem(p); // (a dedup can rewrite a new skill into an edit: the resolved text again)
  if (bad) return refuse(bad);
  const ids = citedIds(p);
  const ev = readEvidence(ctx.cwd, { env: ctx.env });
  if (!ev) return refuse("a proposal that cites a cluster rests on the last brief's evidence, and there is none (ask for the brief again)");
  const unknown = ids.filter((id) => !ev.clusters.some((c) => c.id === id));
  if (unknown.length) return refuse(`${unknown[0]} is not a cluster of local evidence from this project's last brief: only a cluster the brief shows can be cited`);
  if (ids.length > 1) return refuse("a proposal rests on one cluster: cite one");
  if (Date.now() - ev.built > EVIDENCE_FRESH_MS) return refuse("the evidence is from a brief over a day old: ask for the brief again");
  const cluster = ev.clusters.find((c) => c.id === ids[0]);
  const fromEvidence = (x) => SKILL_KINDS.includes(x.kind) && citedIds(x).some((id) => ev.clusters.some((c) => c.id === id));
  // The stored proposals of the session (every status) and the cited ones of this same submit that came before (ctx.batch: the wrap-up validates the
  // whole answer before it stores any of it, so the stored ones alone would not see the earlier ones of the batch).
  const mine = [...everything(ctx.cwd).filter((x) => (!ev.session || x.session === ev.session) && fromEvidence(x)), ...(Array.isArray(ctx.batch) ? ctx.batch.filter(fromEvidence) : [])];
  if (mine.length >= MAX_EVOLVE_PER_SESSION) return refuse(`at most ${MAX_EVOLVE_PER_SESSION} proposals made from local evidence count for one session (rejected or replaced ones too)`);
  if (p.kind === "skill-new") {
    const why = newSkillProblem(String(p.body ?? ""), cluster);
    return why ? refuse(why) : null;
  }
  if (p.kind === "skill-update") {
    const why = updateProblem(base, result, cluster);
    return why ? refuse(why) : null;
  }
  if (p.kind === "skill-lesson" && !String(p.append ?? "").includes(cluster.id)) return refuse(`a lesson made from evidence ends with its cluster id (${cluster.id}) in its text`);
  return null;
}

/** afterApply(ctx, result): the sentence the review line gains: only the id the evidence confirms, never one the proposal merely names. */
function afterApply(ctx) {
  const ev = readEvidence(ctx.cwd, { env: ctx.env });
  const c = ev?.clusters.find((x) => citedIds(ctx.p).includes(x.id));
  return c ? { ok: true, text: provenanceNote(c, c.id) } : null;
}

// The second row is the trigger regression gate (gate.mjs, E2), the third the new-skill dedupe, listing budget and weekly cap (budget.mjs, E3), the
// fourth the web-source checks (research.mjs, E4), the fifth the retire rules (retire.mjs, E4): they run after the evidence checks above (pack row order).
export const kinds = Object.freeze([Object.freeze({ augment: Object.freeze([...SKILL_KINDS]), validate, resolve, afterApply }), gateKind, budgetKind, researchKind, retireKind]);
