// The search tokenizer of the catalog, used to build the index and (at run time) to read a query, so
// the two always agree. Not the overlap tokenizer of src/packs/trigger-score.mjs: that one drops
// words under 3 letters and "use", "when" and "not", which search needs.

// The second list is how a question is put, not what it asks for.
const STOP = new Set([
  ..."the and for with that this from your you are was were have has had but all any can then them they into than its our their there here been being does doing did will would should could also just such each other some more most very only own".split(" "),
  ..."how why what which please help want need get".split(" "),
]);
/** Short words that carry meaning; the vocabulary adds its own. */
const SHORT = ["ui", "ux", "ci", "cd", "go", "qa", "ai", "db", "js", "3d", "pr", "os", "ml"];

export function shortWords(vocab = {}) {
  const fromVocab = ["stack", "field", "phase", "form"].flatMap((k) => vocab[k] ?? []).flatMap((tag) => tag.split("-"));
  return new Set([...SHORT, ...fromVocab.filter((w) => w.length === 2)]);
}

/**
 * A light suffix stemmer: plurals, -ing and -ed. A doubled consonant and a last "e" go too, so
 * "commit" and "committed", "merge" and "merged" are one word.
 */
export function stem(w) {
  const base = bare(w);
  return base.length > 3 && base.endsWith("e") ? base.slice(0, -1) : base;
}

function bare(w) {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) return single(w.slice(0, -3));
  if (w.length > 4 && w.endsWith("ed")) return single(w.slice(0, -2));
  if (w.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

const single = (w) => (/([bdgmnprt])\1$/.test(w) ? w.slice(0, -1) : w);

export function catalogTokens(text, short = shortWords()) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter((w) => (w.length >= 3 || short.has(w)) && !STOP.has(w))
    .map(stem);
}
