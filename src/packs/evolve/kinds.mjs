// The evolve pack's wrap-up checks (packs-2 plan 4.4 and 5.11, E1L): one `augment` row over the skill kinds. An augment only judges (it may refuse,
// never change a proposal); it acts on proposals that CITE a cluster id (`ev-` and eight hex digits: provenance.mjs), the ones made from
// local evidence. A skill proposal that cites none is the wrap-up loop's ordinary one and is untouched.
//
//   validate   an evolve-origin skill carries no power: no allowed-tools, hooks, scripts, inline shell, context, agent or shell key (powers.mjs)
//   resolve    the cited cluster must be one the last brief really showed (evidence-store.mjs); at most 2 evolve proposals a session; a new
//              skill carries its provenance front matter and a `version`; a change to a skill raises `version` and names the cluster; a
//              lesson names the cluster in its text
//   afterApply tells the user what the provenance says (the review line gets the sentence)
//
// Synchronous on purpose (the wrap-up calls these in line), Node-only, no model, no network. This file is loaded by the kind registry, so it
// imports only leaf modules: no wrapup store, schema or screen (a static import of those would be a cycle at start-up).

import { listJson, readJson, sub } from "../../wrapup/util.mjs";
import { readEvidence } from "./evidence-store.mjs";
import { citedIds, newSkillProblem, provenanceNote, updateProblem } from "./provenance.mjs";
import { powerProblem } from "./powers.mjs";

/** At most this many evolve-origin proposals wait for one session (inside the wrap-up's non-learning cap of 3). */
export const MAX_EVOLVE_PER_SESSION = 2;
export const SKILL_KINDS = Object.freeze(["skill-new", "skill-update", "skill-lesson"]);

const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });

/** The proposals that wait, as the wrap-up store keeps them (read directly: the store module is not loaded here). */
function waiting(cwd) {
  try {
    return listJson(sub(cwd, "proposals")).map((f) => readJson(f)).filter((p) => p && p.status === "pending");
  } catch {
    return [];
  }
}

/** validate(p): a frozen copy of the cleaned proposal. */
function validate(p) {
  if (!citedIds(p).length) return null;
  const bad = powerProblem(p);
  return bad ? refuse(bad) : null;
}

/** resolve(ctx, r): ctx has the folder and the (frozen) proposal; r is the resolved result (`r.p.diff` for a change to an existing skill). */
function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  const ids = citedIds(p);
  if (!ids.length) return null;
  const ev = readEvidence(ctx.cwd, { env: ctx.env });
  const cluster = ev?.clusters.find((c) => ids.includes(c.id));
  if (!cluster) return refuse(`${ids[0]} is not a cluster of local evidence from this project's last brief: only a cluster the brief names can be cited`);
  // Powers again on the resolved text (a dedup can rewrite a new skill into an edit of an existing one).
  const bad = powerProblem(p);
  if (bad) return refuse(bad);
  const mine = waiting(ctx.cwd).filter((x) => SKILL_KINDS.includes(x.kind) && (!ev.session || x.session === ev.session) && citedIds(x).some((id) => ev.clusters.some((c) => c.id === id)));
  if (mine.length >= MAX_EVOLVE_PER_SESSION) return refuse(`at most ${MAX_EVOLVE_PER_SESSION} proposals made from local evidence wait for one session: review or reject one first`);
  if (p.kind === "skill-new") {
    const why = newSkillProblem(String(p.body ?? ""), cluster);
    return why ? refuse(why) : null;
  }
  if (p.kind === "skill-update") {
    const why = updateProblem(p.diff, cluster);
    return why ? refuse(why) : null;
  }
  if (p.kind === "skill-lesson" && !String(p.append ?? "").includes(cluster.id)) return refuse(`a lesson made from evidence ends with its cluster id (${cluster.id}) in its text`);
  return null;
}

/** afterApply(ctx, result): the sentence the review line gains. */
function afterApply(ctx) {
  const id = citedIds(ctx.p)[0];
  if (!id) return null;
  const c = readEvidence(ctx.cwd, { env: ctx.env })?.clusters.find((x) => x.id === id);
  return { ok: true, text: provenanceNote(c, id) };
}

export const kinds = Object.freeze([Object.freeze({ augment: Object.freeze([...SKILL_KINDS]), validate, resolve, afterApply })]);
