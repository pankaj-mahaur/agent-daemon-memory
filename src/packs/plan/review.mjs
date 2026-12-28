// Plan review rounds (plugin-packs-2 plan, 4.1; part PL2). Agent-side: plan_write review_record calls it.
//
//   rounds: [{ n (1|2), planHash, findings: [{ lens, sev, text<=240, resolved }] (at most 8 per lens), at, mac }]
//
// A round says "a review of THIS version of the plan was recorded": its `planHash` is the plan's hash when it was recorded, and its own
// agent seal (purpose plan-round) is bound to the plan's place, so a round copied from another plan or hand-edited does not count. An
// amend of a hashed field leaves the rounds in the record but none of them matches any more. The engine takes at most 2 rounds per plan
// (a cost bound): a third is refused. What still blocks after round 2 is written into the plan's risks (outcome `risks`) and the work goes on.
//
// The findings are the reviewers' text: data, never instructions. They are shown through wrapUntrusted (origin "reviewer").

import { sealAgent, verifyAgent, AGENT_SEAL_PURPOSE } from "../../security/agent-seal.mjs";
import { holdsSecret } from "../../wrapup/scrub.mjs";
import { LIMITS, PlanInvalid, cleanLine, hashOf, recordSize } from "./model.mjs";
import { validSession } from "./session.mjs";
import { PlanRefused, currentPlan, readPlan, writePlan } from "./store.mjs";

export const MAX_ROUNDS = 2;
export const LENSES = Object.freeze(["tech", "product"]);
export const SEVS = Object.freeze(["critical", "high", "medium", "low"]);
export const FINDING_MAX = 240;
export const PER_LENS = 8;

/** The place a round's seal is bound to (the same place the record's own seal names). */
export const roundBind = (project, planId) => `plans/${project}/${planId}.json`;

/** Findings from the caller → the cleaned list. Throws PlanInvalid with every problem. */
export function cleanFindings(raw) {
  const problems = [];
  if (!Array.isArray(raw)) throw new PlanInvalid(["findings must be a list (empty when the reviewers found nothing)"]);
  const out = [];
  const per = Object.fromEntries(LENSES.map((l) => [l, 0]));
  raw.forEach((f, i) => {
    if (!f || typeof f !== "object" || Array.isArray(f)) return problems.push(`finding ${i + 1} must be {lens, sev, text}`);
    if (!LENSES.includes(f.lens)) return problems.push(`finding ${i + 1} lens must be ${LENSES.join(" or ")}`);
    if (!SEVS.includes(f.sev)) return problems.push(`finding ${i + 1} sev must be ${SEVS.join(", ")}`);
    const text = typeof f.text === "string" ? cleanLine(f.text) : "";
    if (!text) return problems.push(`finding ${i + 1} text is empty`);
    if (text.length > FINDING_MAX) return problems.push(`finding ${i + 1} text is over ${FINDING_MAX} characters`);
    if (holdsSecret(text)) return problems.push(`finding ${i + 1} holds what looks like a secret`);
    if (f.resolved !== undefined && typeof f.resolved !== "boolean") return problems.push(`finding ${i + 1} resolved must be true or false`);
    if (++per[f.lens] > PER_LENS) return problems.push(`more than ${PER_LENS} ${f.lens} findings: keep the most serious`);
    out.push({ lens: f.lens, sev: f.sev, text, resolved: f.resolved === true });
  });
  if (problems.length) throw new PlanInvalid([...new Set(problems)]);
  return out;
}

/** A finding that still blocks: critical or high, not resolved. */
export const blocking = (findings) => (findings ?? []).filter((f) => (f.sev === "critical" || f.sev === "high") && f.resolved !== true);

/** The outcome after a round: clean (nothing blocks), revise (fix, then one more review), risks (round 2 still blocks: the findings are the plan's risks, and the work goes on). */
export const outcomeOf = (round) => (!round ? "none" : blocking(round.findings).length === 0 ? "clean" : round.n >= MAX_ROUNDS ? "risks" : "revise");

/** Only the rounds whose own seal verifies for this plan's place, in order. */
export function verifiedRounds(record, { root, project }) {
  if (!record || !Array.isArray(record.rounds)) return [];
  const bind = roundBind(project, record.id);
  return record.rounds.filter((r) => r && typeof r === "object" && verifyAgent(r, AGENT_SEAL_PURPOSE.planRound, { root, bind }));
}

/**
 * → { count, last, outcome, matching } for the plan as it is now. `count` is every recorded round (the cap counts them all, sealed or not);
 * `matching` the verified rounds of the CURRENT hash (an amend of a hashed field leaves none).
 */
export function reviewState(record, { root, project }) {
  const all = Array.isArray(record?.rounds) ? record.rounds : [];
  const ok = verifiedRounds(record, { root, project });
  const hash = hashOf(record ?? {});
  const matching = ok.filter((r) => r.planHash === hash);
  const last = ok.at(-1) ?? null;
  return { count: all.length, last, outcome: last && last.planHash === hash ? outcomeOf(last) : last ? "stale" : "none", matching };
}

/** The plan with a last round's open findings added to its risks, most serious first, as many as the plan's own limits take → { record, added, left }. */
export function withRisks(rec, findings) {
  const open = [...blocking(findings)].sort((a, b) => SEVS.indexOf(a.sev) - SEVS.indexOf(b.sev));
  let next = rec;
  let added = 0;
  for (const f of open) {
    const text = cleanLine(`open ${f.sev} review finding: ${f.text}`).slice(0, LIMITS.item);
    const risks = [...(next.risks ?? []), text];
    if (risks.length > LIMITS.risks || recordSize({ ...next, risks, rounds: [] }) > LIMITS.record) break;
    next = { ...next, risks };
    added++;
  }
  return { record: next, added, left: open.length - added };
}

/** Record one review round of the session's plan → { record, round, outcome, risks: {added, left} }. Refuses a third round and a session without an id. */
export function recordRound({ root, project, session, findings, now = Date.now() }) {
  if (!validSession(session)) throw new PlanRefused("no session id");
  const clean = cleanFindings(findings);
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = currentPlan(root, project, session, { adopt: true, now });
    if (!cur) throw new PlanRefused("this session has no plan to review: submit one first");
    const old = cur.record;
    const rounds = Array.isArray(old.rounds) ? old.rounds : [];
    if (rounds.length >= MAX_ROUNDS) throw new PlanRefused(`round ${rounds.length + 1} refused: a plan gets at most ${MAX_ROUNDS} review rounds. Carry on with the plan as it is; what was still open is in its risks.`);
    const round = sealAgent({ n: rounds.length + 1, planHash: hashOf(old), findings: clean, at: now }, AGENT_SEAL_PURPOSE.planRound, { root, bind: roundBind(project, old.id) });
    const outcome = outcomeOf(round);
    const { record: withOpen, ...risks } = outcome === "risks" ? withRisks(old, clean) : { record: old, added: 0, left: 0 };
    const rec = { ...withOpen, rounds: [...rounds, round], updated: now };
    if (JSON.stringify(readPlan(root, project, old.id)) !== JSON.stringify(old)) continue;
    writePlan(root, project, rec);
    return { record: rec, round, outcome, risks };
  }
  throw new PlanRefused("the plan changed while the round was being recorded: try again");
}

/** One line on the review for a plan view: rounds recorded, and the outcome for this version. "" when there was no round. */
export function reviewLine(rs) {
  if (!rs || rs.count === 0) return "";
  const out = rs.outcome === "stale" ? "the plan changed after the last round (no round matches this version)" : `outcome ${rs.outcome}`;
  return `Review: ${rs.count} of ${MAX_ROUNDS} rounds recorded; ${out}.`;
}
