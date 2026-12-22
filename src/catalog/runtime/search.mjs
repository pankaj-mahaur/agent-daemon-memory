// Ranking over the loaded index: deterministic and offline. The order is fixed: hard filters, BM25F,
// priors, kind diversity, shortlist, and "no confident match" instead of a nearest bad fit.
import { catalogTokens, stem } from "./tokens.mjs";

export const SEARCH = Object.freeze({
  k1: 1.2,
  b: 0.75,
  synonymWeight: 0.6,
  alternates: 3,
  stackBoost: 0.1,
  stackCap: 0.3,
  installedBoost: 0.15,
  perKind: 3,
  diverseTop: 8,
  cut: 0.55,
  min: 5,
  max: 10,
  limitMax: 20,
  queryChars: 500,
  queryWords: 32,
});

/**
 * The "no confident match" tests: the best hit holds `words` of the query's words, or any hit holds
 * the `strong` share of them by rarity and at least two of them (one rare word in a body is chance);
 * and the best raw score reaches `abs`. Tuned on the dev rows
 * of evals/catalog/queries.jsonl; a count tells a real request from an unrelated one better than a
 * share does, because one word no item holds is enough to halve the share.
 */
export const FLOOR = Object.freeze({ words: 3, strong: 0.4, abs: 0.25 });

/** Words that help rank but say nothing about the job, so they are not one of the `words` of a match. */
const FILLER = new Set("not use when after before one new now out off again still".split(" ").map(stem));

export class SearchInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "SearchInputError";
  }
}

function checkInput(query, limit) {
  if (typeof query !== "string") throw new SearchInputError("a query is needed");
  if (query.length > SEARCH.queryChars) throw new SearchInputError(`the query is over ${SEARCH.queryChars} characters`);
  if (new Set(query.toLowerCase().split(/\s+/).filter(Boolean)).size > SEARCH.queryWords) throw new SearchInputError(`the query has over ${SEARCH.queryWords} different words`);
  if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= SEARCH.limitMax)) throw new SearchInputError(`limit is a whole number from 1 to ${SEARCH.limitMax}`);
}

/** The hard filters. Proposed and retired items are never searched. */
function filterOf({ kind, category, stack, field, include, experimental, where }) {
  const old = include.includes("deprecated");
  const trial = experimental || include.includes("experimental");
  const tagged = (tags, wanted) => !wanted.length || tags.includes("any") || wanted.some((w) => tags.includes(w));
  return (row) =>
    (row.status === "accepted" || (old && (row.status === "deprecated" || row.status === "superseded"))) &&
    (trial || row.tier !== "experimental") &&
    (!kind || row.kind === kind) &&
    (!category || row.category === category || row.also.includes(category)) &&
    tagged(row.tags.stack, stack) &&
    tagged(row.tags.field, field) &&
    (!where || where(row));
}

/**
 * BM25F over the postings, whose counts already carry the field weights. A query word and its synonyms
 * count once per item, as the best of them. -> { score: Map<doc, raw>, covered: (doc) => 0..1,
 * held: (doc) => the number of query words the item holds }
 */
function lexical({ postings, synonyms }, words) {
  const { k1, b } = SEARCH;
  const total = postings.docs.length;
  const pairsOf = (term) => (Object.hasOwn(postings.terms, term) ? postings.terms[term] : []);
  const idf = (df) => Math.log(1 + (total - df + 0.5) / (df + 0.5));
  const score = new Map();
  const matched = new Map();
  const count = new Map();
  let weight = 0;
  for (const word of words) {
    const own = idf(pairsOf(word).length / 2);
    weight += own;
    const best = new Map();
    const alternates = (synonyms.get(word) ?? []).slice(0, SEARCH.alternates);
    for (const [term, factor] of [[word, 1], ...alternates.map((a) => [a, SEARCH.synonymWeight])]) {
      const pairs = pairsOf(term);
      const rarity = idf(pairs.length / 2);
      for (let i = 0; i < pairs.length; i += 2) {
        const doc = pairs[i];
        const tf = pairs[i + 1] / (postings.unit ?? 1);
        const value = (factor * rarity * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * postings.len[doc]) / postings.avgdl));
        // The word itself comes first, so the first factor seen is the highest.
        const had = best.get(doc);
        if (!had) best.set(doc, { value, factor });
        else had.value = Math.max(had.value, value);
      }
    }
    for (const [doc, hit] of best) {
      score.set(doc, (score.get(doc) ?? 0) + hit.value);
      matched.set(doc, (matched.get(doc) ?? 0) + own * hit.factor);
      if (!FILLER.has(word)) count.set(doc, (count.get(doc) ?? 0) + 1);
    }
  }
  return { score, covered: (doc) => (weight ? (matched.get(doc) ?? 0) / weight : 0), held: (doc) => count.get(doc) ?? 0 };
}

/** At most `perKind` of one kind among the first `diverseTop`; the rest follow in their order. */
function diverse(ranked) {
  const head = [];
  const rest = [];
  const count = new Map();
  for (const hit of ranked) {
    const n = count.get(hit.row.kind) ?? 0;
    if (head.length < SEARCH.diverseTop && n < SEARCH.perKind) {
      head.push(hit);
      count.set(hit.row.kind, n + 1);
    } else rest.push(hit);
  }
  return [...head, ...rest];
}

function facetsOf(hits) {
  const facets = { category: {}, kind: {}, stack: {} };
  const add = (key, value) => (facets[key][value] = (facets[key][value] ?? 0) + 1);
  for (const { row } of hits) {
    add("category", row.category);
    add("kind", row.kind);
    for (const tag of row.tags.stack) add("stack", tag);
  }
  return facets;
}

const card = ({ row, score }) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  summary: row.summary,
  category: row.category,
  sub: row.sub,
  tier: row.tier,
  status: row.status,
  version: row.version,
  cost: row.cost,
  size: { body: row.size.body, refs: row.size.refs },
  stack: row.tags.stack,
  siblings: row.siblings,
  not_for: row.not_for ?? null,
  score: Number(score.toFixed(3)),
  ...(row.status === "accepted" ? {} : { warning: row.status }),
});

/**
 * -> { status: "ok" | "no-match" | "more-words", total, cards, facets }.
 * `stack` and `field` hide what does not fit; `facts` (the project's) and `installed` (ids) only lift.
 * `where` is one more hard filter on a row, for the filters only a person's command has.
 */
export function search(index, { query, kind, category, stack = [], field = [], include = [], limit, experimental = false, facts = {}, installed = [], floor = {}, where } = {}) {
  checkInput(query, limit);
  const wanted = query.trim().toLowerCase();
  const words = [...new Set(catalogTokens(wanted, index.short))];
  const isExact = (row) => row.id === wanted || row.title.toLowerCase() === wanted;
  const none = (status) => ({ status, total: 0, cards: [], facets: facetsOf([]) });
  if (!words.length && !index.rows.some(isExact)) return none("more-words");

  const keep = filterOf({ kind, category, stack, field, include, experimental, where });
  const { score: raw, covered, held } = lexical(index, words);
  const hits = [];
  index.postings.docs.forEach((id, doc) => {
    const row = index.byId.get(id);
    const exact = isExact(row);
    if ((raw.has(doc) || exact) && keep(row)) hits.push({ row, doc, exact, raw: raw.get(doc) ?? 0 });
  });
  if (!hits.length) return none("no-match");

  // 1.0 is the best lexical hit; `rank_prior` is the tier and deprecation factor the build wrote.
  const best = hits.reduce((n, h) => Math.max(n, h.raw), 0);
  const stacks = new Set([...stack, ...(facts.stack ?? [])].filter((s) => s !== "any"));
  const have = new Set(installed);
  for (const hit of hits) {
    const lift = Math.min(SEARCH.stackCap, SEARCH.stackBoost * hit.row.tags.stack.filter((s) => stacks.has(s)).length);
    hit.score = (best ? hit.raw / best : 0) * hit.row.rank_prior + lift + (have.has(hit.row.id) ? SEARCH.installedBoost : 0);
  }
  hits.sort((a, b) => b.exact - a.exact || b.score - a.score || (a.row.id < b.row.id ? -1 : 1));

  const limits = { ...FLOOR, ...floor };
  // The floor reads the match alone, never a lift.
  const plain = hits.reduce((a, h) => (h.raw * h.row.rank_prior > a.raw * a.row.rank_prior ? h : a));
  const fits = held(plain.doc) >= limits.words || hits.some((h) => covered(h.doc) >= limits.strong && held(h.doc) >= Math.min(2, words.length));
  if (!hits.some((h) => h.exact) && (best < limits.abs || !fits)) return none("no-match");

  const top = hits.reduce((n, h) => Math.max(n, h.score), 0);
  const close = hits.filter((h) => h.exact || h.score >= SEARCH.cut * top).length;
  const count = limit ?? Math.min(SEARCH.max, Math.max(SEARCH.min, close));
  const ordered = kind ? hits : diverse(hits);
  return { status: "ok", total: hits.length, cards: ordered.slice(0, count).map(card), facets: facetsOf(hits) };
}
