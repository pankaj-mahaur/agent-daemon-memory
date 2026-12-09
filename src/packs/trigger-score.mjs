// The one shared scorer for "does this text look like that skill's trigger?" (packs-2 plan 4.4). Pure: no imports, so the prompt hook
// can load it and the wrap-up loop's `overlapScore` delegates to it (wrapup/skills.mjs), which keeps one definition of "overlap".
//
// Two uses, one set of word rules:
//   draft against an existing skill   overlapScore: a blend of trigger-phrase overlap and body keyword overlap (0..1), the wrap-up dedup
//   a prompt against a skill's index  promptScore: overlap coefficient of the prompt's words and the skill's trigger words, with the
//                                     number of shared words (a hit on one generic word is no hit)
// A deterministic lexical proxy for "would the host have loaded this skill". It is not the host's real triggering.

const STOP = new Set("the and for with that this from when you your are was were have has had not but all any can use used using into than then them they their what which will would should could also only just very more most some such each other these those about after before over under between while where there here how why who whom whose its it's".split(" "));

/** Lower-case words of 3+ letters (digits kept), without stop words. */
export function tokens(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

export function topKeywords(text, n = 5) {
  const freq = new Map();
  for (const w of tokens(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([w]) => w);
}

/** Overlap coefficient of two word lists: |A ∩ B| / min(|A|, |B|). */
export function overlapCoefficient(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

/** The blended score of a draft against one existing skill (0..1). Moved here unchanged from wrapup/skills.mjs. */
export function overlapScore(draft, existing) {
  const trigger = overlapCoefficient(tokens(draft.description), tokens(`${existing.description} ${existing.triggers?.join(" ") ?? ""}`));
  const keys = topKeywords(draft.body, 5);
  const bodyWords = new Set(tokens(existing.body));
  const body = keys.length ? keys.filter((k) => bodyWords.has(k)).length / keys.length : 0;
  return 0.6 * trigger + 0.4 * body;
}

/** A prompt scores "high" against a skill at this overlap, with at least MIN_SHARED words in common and a prompt of MIN_PROMPT_WORDS. */
export const HIGH_AT = 0.6;
export const MIN_SHARED = 3;
export const MIN_PROMPT_WORDS = 4;
/** The most trigger words an index entry keeps per skill. */
export const MAX_SKILL_TOKENS = 80;

/** The trigger words of a skill: its name's words, its description, its when_to_use and quoted trigger phrases. Unique, in first-seen order, capped. */
export function skillTokens({ name, description, whenToUse, triggers } = {}) {
  const seen = new Set();
  for (const w of tokens(`${name ?? ""} ${description ?? ""} ${whenToUse ?? ""} ${(triggers ?? []).join(" ")}`)) {
    if (seen.size >= MAX_SKILL_TOKENS) break;
    seen.add(w);
  }
  return [...seen];
}

/** The words of a prompt (unique) for promptScore. */
export const promptTokens = (prompt) => [...new Set(tokens(String(prompt ?? "").slice(0, 4000)))];

/** → { score, shared } for a prompt's words against one skill's trigger words. */
export function promptScore(promptWords, skillWords) {
  const S = skillWords instanceof Set ? skillWords : new Set(skillWords);
  if (!promptWords.length || !S.size) return { score: 0, shared: 0 };
  let shared = 0;
  for (const w of promptWords) if (S.has(w)) shared++;
  return { score: shared / Math.min(promptWords.length, S.size), shared };
}

/** Is that a high score by the rules above? */
export const isHigh = ({ score, shared }, promptWordCount) => score >= HIGH_AT && shared >= MIN_SHARED && promptWordCount >= MIN_PROMPT_WORDS;
