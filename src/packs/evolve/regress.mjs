// The trigger regression simulator (packs-2 plan 4.4, E2): would an edit to a skill's description change which prompts "fire" it?
// Pure and lexical: it scores a case's text against a skill's trigger words with the one shared scorer (packs/trigger-score.mjs), the same
// rule the usage log's miss detector uses. STATED LIMIT: this is a deterministic proxy for the host's real triggering, not the real thing.
// It only gates regressions; it never proves a skill triggers well.
//
// A case is { id, text, expect: "fire" | "skip", split: "train" | "test" }. A case is PASSING for a skill when the skill's trigger words
// score high for the text exactly when the case says "fire". An edit is rejected when
//   - the test-split pass count falls (the split is 60/40, train/test; the test half is the one nobody tuned the edit against),
//   - a case that passed before fails after (a flip), whichever split it is in, or
//   - a case from ANOTHER skill's set that did not fire this skill before now does (the edit steals that skill's prompts).
// The report is plain counts, ids and names (no prompt text), so it can sit in a signed proposal and be recomputed at apply.
// No I/O, no imports beyond the scorer.

import { isHigh, promptScore, promptTokens } from "../trigger-score.mjs";

export const REPORT_FORMAT = 1;
/** Report lists are capped so the stored report stays small. */
const LIST_MAX = 10;

/** Does this text fire a skill with these trigger words? */
export function fires(text, skillTokens) {
  const words = promptTokens(text);
  return isHigh(promptScore(words, skillTokens), words.length);
}

/** → { train: {n, pass}, test: {n, pass}, passing: Set<id> } for a skill's cases against trigger words. */
export function evaluate(cases, skillTokens) {
  const out = { train: { n: 0, pass: 0 }, test: { n: 0, pass: 0 }, passing: new Set() };
  for (const c of cases) {
    const part = c.split === "test" ? out.test : out.train;
    part.n++;
    if (fires(c.text, skillTokens) === (c.expect === "fire")) {
      part.pass++;
      out.passing.add(c.id);
    }
  }
  return out;
}

const counts = (e) => ({ train: `${e.train.pass}/${e.train.n}`, test: `${e.test.pass}/${e.test.n}` });

/**
 * Judge an edit.
 *   name          the skill being edited
 *   cases         its eval set
 *   before, after its trigger words before and after the edit
 *   others        [{ name, cases }] the other skills' sets (only their "fire" cases matter here)
 * → { format, skill, ok, why, before: {train, test}, after: {train, test}, cases, flips: [id], steals: [{skill, id}] }
 */
export function regress({ name, cases, before, after, others = [] }) {
  const b = evaluate(cases, before);
  const a = evaluate(cases, after);
  const flips = [...b.passing].filter((id) => !a.passing.has(id)).sort();
  const steals = [];
  for (const o of others) {
    if (o.name === name) continue;
    for (const c of o.cases ?? []) {
      if (c.expect !== "fire") continue;
      if (!fires(c.text, before) && fires(c.text, after)) steals.push({ skill: o.name, id: c.id });
    }
  }
  const reasons = [];
  // (the test split of this skill's own set; with no test case there is nothing to fall)
  if (a.test.pass < b.test.pass) reasons.push(`the test-split score falls from ${b.test.pass}/${b.test.n} to ${a.test.pass}/${a.test.n}`);
  if (flips.length) reasons.push(`${flips.length} case${flips.length > 1 ? "s" : ""} that passed now fail`);
  if (steals.length) reasons.push(`it would now fire for ${steals.length} prompt${steals.length > 1 ? "s" : ""} from ${[...new Set(steals.map((s) => s.skill))].slice(0, 3).join(", ")}`);
  return {
    format: REPORT_FORMAT,
    skill: name,
    ok: reasons.length === 0,
    why: reasons.length ? reasons.join("; ") : null,
    before: counts(b),
    after: counts(a),
    cases: cases.length,
    flips: flips.slice(0, LIST_MAX),
    steals: steals.slice(0, LIST_MAX),
  };
}
