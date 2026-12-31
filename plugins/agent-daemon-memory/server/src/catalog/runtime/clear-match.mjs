// Whether a search has one clear match, so that the answer may carry the beginning of its text. Strict: a wrong text
// costs the reader more than a missing one, and the cards stand above it either way.
import { search, SEARCH } from "./search.mjs";

/**
 * `abs`: the raw score a hit must reach (the `abs` of FLOOR is the bar for an answer at all). About two rare words of
 * the request that its item is all about, or more that it holds less firmly. `margin`: the most the second hit may
 * score, as a part of the first.
 *
 * Chosen on the dev rows of evals/catalog/queries.jsonl and the "calibration" rows of evals/catalog/clear-match.jsonl;
 * the frozen rows and the "check" rows only say whether it held (test/catalog-clear-match.test.mjs).
 */
export const CLEAR = Object.freeze({ abs: 9, margin: 0.75 });

/**
 * -> the id of the clear match, or null. `opts` are the search's, `cards` what it found.
 *
 * Asked of a plain search for the same words: without the caller's filters, since a filter that hides the better item
 * makes the next one look clear, and without the project's facts, since a lift is no match of words. The item it finds
 * must also be the first card shown. A plain search holds no experimental and no old item, so neither is ever a clear
 * match. A caller who asks for those, or for a long list, is browsing and gets the cards alone.
 */
export function clearMatch(index, { query, include = [], limit = 0 }, cards) {
  if (!cards.length || include.length || limit > SEARCH.max) return null;
  const [first, second] = search(index, { query, limit: 2, floor: { abs: CLEAR.abs } }).cards;
  if (!first || first.id !== cards[0].id) return null;
  const wanted = query.trim().toLowerCase();
  const named = first.id === wanted || first.title.toLowerCase() === wanted;
  return named || !second || second.score <= CLEAR.margin * first.score ? first.id : null;
}
