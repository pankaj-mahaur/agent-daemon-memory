// Words of a request that stand near each other in it and in a line of an item too: "reset" and "password" in one
// breath are about one thing, while the same words in two places of a card may be there by chance.

/** term -> its number in the `lines` of the postings: its place among the keys of `terms`, counted from 1. */
export function termNumbers(terms) {
  if (!numbered.has(terms)) numbered.set(terms, new Map(Object.keys(terms).map((term, i) => [term, i + 1])));
  return numbered.get(terms);
}
/** Counted once for each loaded catalog, not for each request. */
const numbered = new WeakMap();

const key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);

/**
 * The pairs of a request's words, at most `reach` apart: pair -> how much it counts, 1 for two neighbours and less
 * the further apart. A synonym may stand for one of the two, at `synonymWeight`.
 */
function pairsOf(words, synonyms, { reach, synonymWeight }) {
  const pairs = new Map();
  const add = (a, b, weight) => {
    if (a !== b && weight > (pairs.get(key(a, b)) ?? 0)) pairs.set(key(a, b), weight);
  };
  words.forEach((a, i) => {
    for (let gap = 1; gap <= reach && i + gap < words.length; gap++) {
      const b = words[i + gap];
      add(a, b, 1 / gap);
      for (const other of synonyms.get(a) ?? []) add(other, b, synonymWeight / gap);
      for (const other of synonyms.get(b) ?? []) add(a, other, synonymWeight / gap);
    }
  });
  return pairs;
}

/**
 * -> Map<doc, what its near pairs add to its score>. A pair counts once an item, where its words stand closest, and
 * more the fewer items have it: `idf` of their number, as for a word.
 */
export function nearness({ postings, synonyms }, words, idf, options) {
  const numbers = termNumbers(postings.terms);
  const asked = new Map();
  for (const [pair, weight] of pairsOf(words, synonyms, options)) {
    const [a, b] = pair.split(" ").map((w) => numbers.get(w));
    if (a && b) for (const [x, y] of [[a, b], [b, a]]) asked.set(x, (asked.get(x) ?? new Map()).set(y, { pair, weight }));
  }
  // Nearly every word of every line is one that was not asked, so that test is the cheapest there is.
  const isAsked = new Uint8Array(numbers.size + 1);
  for (const number of asked.keys()) isAsked[number] = 1;
  const holders = new Map();
  postings.lines.forEach((line, doc) => {
    for (let i = 0; i < line.length; i++) {
      if (!isAsked[line[i]]) continue;
      const others = asked.get(line[i]);
      for (let gap = 1; gap <= options.reach && line[i + gap]; gap++) {
        const hit = others.get(line[i + gap]);
        if (!hit) continue;
        if (!holders.has(hit.pair)) holders.set(hit.pair, new Map());
        const held = holders.get(hit.pair);
        held.set(doc, Math.max(held.get(doc) ?? 0, hit.weight / gap));
      }
    }
  });
  const sum = new Map();
  for (const held of holders.values()) for (const [doc, value] of held) sum.set(doc, (sum.get(doc) ?? 0) + value * idf(held.size));
  return sum;
}
