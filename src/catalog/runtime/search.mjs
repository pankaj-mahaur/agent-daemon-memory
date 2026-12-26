// Ranking over the loaded index: deterministic and offline. The order is fixed: hard filters, BM25F,
// priors, kind diversity, shortlist, and "no confident match" instead of a nearest bad fit.
import { nearness } from "./near.mjs";
import { catalogTokens, everyWord, stem } from "./tokens.mjs";

export const SEARCH = Object.freeze({
  k1: 1.2,
  synonymWeight: 0.5,
  phraseWeight: 0.7,
  fillerWeight: 0.6,
  // What two words near each other in the request and in a line of the item add, and how near is near.
  nearWeight: 0.4,
  reach: 5,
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
 * The "no confident match" tests: the best hit is about `words` of the query's words, or any hit holds
 * the `strong` share of them by rarity and is about `least` of one (a mention in a body is chance); and
 * the best raw score reaches `abs`. "About" is counted by how firmly a word is held, see `held` below:
 * with synonyms, some item mentions a few words of any request.
 *
 * The more items, the better the best chance match, by about the log of their number. So one hit's `fit`
 * (the words it holds, plus `share` times the part of the query they make up, plus `raw` times its raw
 * score: a word its title holds says more than one its text mentions) must reach
 * `scale * log2(items)`, unless it holds every word that was asked, itself or by a synonym. A request from
 * another field shares its common words with some item and not its telling ones, so the part counts by
 * rarity, and each word that no item is about (none holds it to `known`) asks more: `strange` for each
 * doubling of the items past two to the power of `few`, as a small catalog does not know many words. Tuned
 * on the dev rows of evals/catalog/queries.jsonl, the train half of the trigger sets and requests from
 * other fields, at 36 to 750 items.
 */
export const FLOOR = Object.freeze({ words: 1.5, strong: 0.45, least: 0.5, abs: 0.25, scale: 0.34, share: 4, raw: 0.1, known: 0.2, strange: 0.15, few: 5 });

/**
 * Words of how people talk, not of the job: they still help rank, at `fillerWeight`, and are not one of
 * the `words` of a match. Those that never help are the STOP words of tokens.mjs.
 */
const FILLER = new Set([
  ..."not use when after before one new now out off again still two three first last next back".split(" "),
  ..."make sure give tell show look see set put say come came goes going let know okay like right really actually basically maybe yeah hey".split(" "),
  ..."thing something someone somebody anyone anything everything nothing every always never even already instead because where who while without".split(" "),
  ..."much many way too about over down today good little few same whole another part able kind sort lot bit got getting".split(" "),
  // Short forms, typed without the apostrophe or cut at it.
  ..."cant dont didnt doesnt isnt wasnt wont wouldnt couldnt shouldnt havent hasnt arent werent ive youre theyre thats whats theres".split(" "),
  ..."don didn doesn isn wasn wouldn couldn shouldn haven hasn aren weren pls plz gonna wanna gotta kinda".split(" "),
].map(stem));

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

/** Where a phrase that starts at `at` ends in `all`, or -1. */
function phraseEnd(all, at, { words, gap }) {
  let end = at;
  for (let n = 1; n < words.length; n++) {
    if (all[end + 1]?.word === words[n]) end += 1;
    else if (n === gap && all[end + 2]?.word === words[n]) end += 2;
    else return -1;
  }
  return end;
}

/**
 * The parts of a query: [{ said, talk, terms: [[term, factor]] }], one for each phrase that stands for another
 * word, in place of its own words, and one for each word left. The first term has the highest factor.
 */
export function readQuery({ synonyms, phrases, short }, query) {
  const all = everyWord(query);
  const parts = [];
  const left = [];
  for (let i = 0; i < all.length; i++) {
    const hit = phrases.get(all[i].word)?.find((p) => phraseEnd(all, i, p) >= 0);
    if (!hit) {
      left.push(all[i].raw);
      continue;
    }
    // "go live" is not about Go: of the phrase's own words only the longer ones are looked for.
    const own = hit.words.filter((w) => w.length > 2 && !FILLER.has(w));
    parts.push({ said: 1, talk: false, terms: [...own.map((w) => [w, 1]), ...hit.means.filter((w) => !own.includes(w)).map((w) => [w, SEARCH.phraseWeight])] });
    const end = phraseEnd(all, i, hit);
    // The word at the star is not the phrase's.
    if (end - i >= hit.words.length) left.push(all[i + hit.gap].raw);
    i = end;
  }
  for (const word of new Set(catalogTokens(left.join(" "), short))) {
    const talk = FILLER.has(word);
    parts.push({ said: talk ? SEARCH.fillerWeight : 1, talk, terms: [[word, 1], ...(synonyms.get(word) ?? []).map((w) => [w, SEARCH.synonymWeight])] });
  }
  return parts;
}

/** How rare a word is that `df` of `total` items hold. Ranking takes its root: one rare word must not outweigh three that fit. */
const rarity = (total, df) => Math.log(1 + (total - df + 0.5) / (df + 0.5));

/**
 * BM25F over the postings, whose counts already carry the field weights and lengths. A query word and its
 * synonyms count once per item, as the best of them. -> { score: Map<doc, raw>, covered: (doc) => 0..1,
 * held: (doc) => how many query words the item is about: one its title or keywords hold is most of 1,
 * one its body mentions in passing a small part; every: (doc) => whether no query word is missing;
 * part: (doc) => the same as a part of the whole query, by rarity; unknown: (shown, least) => how many
 * words, not counting how people talk, no item of `shown` holds to `least` }
 */
function lexical({ postings }, parts) {
  const { k1 } = SEARCH;
  const total = postings.docs.length;
  const pairsOf = (term) => (Object.hasOwn(postings.terms, term) ? postings.terms[term] : []);
  const rare = (df) => rarity(total, df);
  const idf = (df) => Math.sqrt(rare(df));
  const score = new Map();
  const matched = new Map();
  const firm = new Map();
  const part = new Map();
  const count = new Map();
  const holders = [];
  let weight = 0;
  let whole = 0;
  for (const { said, talk, terms } of parts) {
    const own = said * idf(pairsOf(terms[0][0]).length / 2);
    weight += own;
    // No root here: a rare word an item lacks says that the query is about something else.
    const telling = said * rare(pairsOf(terms[0][0]).length / 2);
    whole += telling;
    const best = new Map();
    for (const [term, factor] of terms) {
      const pairs = pairsOf(term);
      // A rare synonym says no more than the common word that was asked.
      const counts = Math.min(own, said * idf(pairs.length / 2));
      for (let i = 0; i < pairs.length; i += 2) {
        const doc = pairs[i];
        const tf = pairs[i + 1] / postings.unit;
        const held = (factor * tf) / (tf + k1);
        const value = held * counts * (k1 + 1);
        // The word itself comes first, so the first factor seen is the highest.
        const had = best.get(doc);
        if (!had) best.set(doc, { value, factor, held });
        else if (value > had.value) Object.assign(had, { value, held });
      }
    }
    if (!talk) holders.push(best);
    for (const [doc, hit] of best) {
      score.set(doc, (score.get(doc) ?? 0) + hit.value);
      matched.set(doc, (matched.get(doc) ?? 0) + own * hit.factor);
      part.set(doc, (part.get(doc) ?? 0) + telling * hit.held);
      count.set(doc, (count.get(doc) ?? 0) + 1);
      if (!talk) firm.set(doc, (firm.get(doc) ?? 0) + hit.held);
    }
  }
  const held = (doc) => firm.get(doc) ?? 0;
  return {
    score,
    covered: (doc) => (weight ? (matched.get(doc) ?? 0) / weight : 0),
    held,
    unknown: (shown, least) => holders.filter((best) => ![...best].some(([doc, hit]) => hit.held >= least && shown(doc))).length,
    every: (doc) => count.get(doc) === parts.length,
    part: (doc) => (whole ? (part.get(doc) ?? 0) / whole : 0),
  };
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
  const words = readQuery(index, wanted);
  const isExact = (row) => row.id === wanted || row.title.toLowerCase() === wanted;
  const none = (status) => ({ status, total: 0, cards: [], facets: facetsOf([]) });
  if (!words.length && !index.rows.some(isExact)) return none("more-words");

  const keep = filterOf({ kind, category, stack, field, include, experimental, where });
  const { score: raw, covered, held, unknown, every, part } = lexical(index, words);
  const total = index.postings.docs.length;
  const near = nearness(index, catalogTokens(wanted, index.short), (df) => Math.sqrt(rarity(total, df)), SEARCH);
  const hits = [];
  index.postings.docs.forEach((id, doc) => {
    const row = index.byId.get(id);
    const exact = isExact(row);
    if ((raw.has(doc) || exact) && keep(row)) hits.push({ row, doc, exact, raw: raw.get(doc) ?? 0, match: (raw.get(doc) ?? 0) + SEARCH.nearWeight * (near.get(doc) ?? 0) });
  });
  if (!hits.length) return none("no-match");

  // 1.0 is the best lexical hit; `rank_prior` is the tier and deprecation factor the build wrote.
  const best = hits.reduce((n, h) => Math.max(n, h.match), 0);
  const stacks = new Set([...stack, ...(facts.stack ?? [])].filter((s) => s !== "any"));
  const have = new Set(installed);
  for (const hit of hits) {
    const lift = Math.min(SEARCH.stackCap, SEARCH.stackBoost * hit.row.tags.stack.filter((s) => stacks.has(s)).length);
    hit.score = (best ? hit.match / best : 0) * hit.row.rank_prior + lift + (have.has(hit.row.id) ? SEARCH.installedBoost : 0);
  }
  hits.sort((a, b) => b.exact - a.exact || b.score - a.score || (a.row.id < b.row.id ? -1 : 1));

  const limits = { ...FLOOR, ...floor };
  // The floor reads the words alone, never a lift, nor how near they stand.
  const plain = hits.reduce((a, h) => (h.raw * h.row.rank_prior > a.raw * a.row.rank_prior ? h : a));
  // A short query may stand in a body alone, but then all of it must.
  const whole = (h) => words.length > 1 && covered(h.doc) > 0.99;
  const fits = held(plain.doc) >= limits.words || hits.some((h) => covered(h.doc) >= limits.strong && (held(h.doc) >= limits.least || whole(h)));
  // Asked of every item a plain search may show: the bar is for the whole catalog, so a filter that hides
  // the item that reaches it must not turn an answer into "no match".
  const plainly = filterOf({ include, experimental, stack: [], field: [] });
  const shown = (doc) => plainly(index.byId.get(index.postings.docs[doc]));
  const size = Math.log2(index.postings.docs.length);
  const enough = limits.scale * size + limits.strange * Math.max(0, size - limits.few) * unknown(shown, limits.known);
  const chance = ![...raw.keys()].some((doc) => (every(doc) || held(doc) + limits.share * part(doc) + limits.raw * raw.get(doc) >= enough) && shown(doc));
  if (!hits.some((h) => h.exact) && (!hits.some((h) => h.raw >= limits.abs) || !fits || chance)) return none("no-match");

  const top = hits.reduce((n, h) => Math.max(n, h.score), 0);
  const close = hits.filter((h) => h.exact || h.score >= SEARCH.cut * top).length;
  const count = limit ?? Math.min(SEARCH.max, Math.max(SEARCH.min, close));
  const ordered = kind ? hits : diverse(hits);
  return { status: "ok", total: hits.length, cards: ordered.slice(0, count).map(card), facets: facetsOf(hits) };
}
