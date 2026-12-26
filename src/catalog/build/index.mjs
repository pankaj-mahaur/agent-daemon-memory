// What search reads: one card per item, BM25F postings and the relations between items.
import { hostLimited } from "../runtime/hosts.mjs";
import { catalogTokens, shortWords } from "../runtime/tokens.mjs";
import { exampleQuestions } from "./cases.mjs";
import { ATTACHABLE, LINK_KEYS } from "./schema.mjs";

const TIER_PRIOR = { core: 1.05, curated: 1, experimental: 0.8 };

export function serveOf(meta) {
  if (ATTACHABLE.includes(meta.kind)) return meta.parent ? "attach" : "on-demand";
  if (meta.delivery === "listed") return "invocable";
  return meta.delivery === "typed" ? "typed" : "on-demand";
}

export const sizeOf = (item) => ({
  body: item.body.length,
  refs: Object.values(item.refs).reduce((n, t) => n + t.length, 0),
  parts: Object.keys(item.refs).sort(),
});

/** The index card: what a search result shows. `sha` is the item's full lock hash. */
export function card(item, sha) {
  const m = item.meta;
  const notFor = m.not_for?.[0];
  return {
    id: m.id,
    kind: m.kind,
    title: m.title,
    summary: m.summary,
    category: m.category,
    sub: m.sub,
    also: m.also ?? [],
    tier: m.tier,
    status: m.status,
    version: m.version,
    cost: m.delivery,
    serve: serveOf(m),
    size: sizeOf(item),
    tags: { phase: m.tags.phase, stack: m.tags.stack, field: m.tags.field, form: m.tags.form },
    needs: m.needs ?? [],
    gate: m.gate ?? [],
    siblings: (m.siblings ?? []).map((s) => s.id),
    parent: m.parent ?? null,
    ...(notFor ? { not_for: notFor.use ? `${notFor.text} -> ${notFor.use}` : notFor.text } : {}),
    origin: m.provenance.origin,
    license: m.provenance.license,
    checked: m.checked,
    sha: sha.slice(0, 12),
    rank_prior: Number((TIER_PRIOR[m.tier] * (["deprecated", "superseded"].includes(m.status) ? 0.4 : 1)).toFixed(3)),
    ...(m.snippets?.length ? { has_snippets: true } : {}),
    ...(hostLimited(m.needs) ? { host_limited: true } : {}),
  };
}

// Counts are stored as whole sixteenths: a word of a long body still counts, and decimals would take
// a third of the postings file.
const UNIT = 16;

/** How much a field's length tells: a word of a field twice the usual length counts little over half. */
const LENGTH = 0.75;

/** id -> what the other items say it is for: "not for X, use this one" in their not_for. */
function pointers(items) {
  const said = new Map();
  for (const { meta } of items) for (const { text, use } of meta.not_for ?? []) if (use) said.set(use, `${said.get(use) ?? ""}${text}\n`);
  return said;
}

/** The fields search weighs, with their BM25F weights. */
function fields(item, pointed) {
  const m = item.meta;
  const lines = item.body.replace(/<<(?:item|shipped):([a-z0-9-]+)>>/g, "$1").split("\n");
  const heading = (l) => /^#{1,6} /.test(l);
  return [
    [5, `${m.title} ${m.id}`],
    // The words people use for the job: written for search, so they weigh more than prose about it.
    [4, (m.keywords ?? []).join(" ")],
    [3, [m.summary, ...m.tags.phase, ...m.tags.stack, ...m.tags.field, ...m.tags.form].join(" ")],
    [2, m.description ?? ""],
    [2, (m.use_when ?? []).join("\n")],
    [2, lines.filter(heading).join("\n")],
    [1, pointed ?? ""],
    // A long body names many things its item is not about.
    [0.25, lines.filter((l) => !heading(l)).join("\n")],
  ];
}

/**
 * One more field: the words of an item's example questions. Each counts once, since how often the examples
 * repeat a word says little. Only counts reach the postings, never a question.
 */
const examples = (asked, short) => [1, [...new Set(catalogTokens(asked.join("\n"), short))]];

/** What one word of a field adds to a count: the longer the field against its usual length, the less. */
const each = (weight, length, usual) => weight / (1 - LENGTH + (LENGTH * length) / (usual || 1));

/**
 * { schema, unit, examples, docs, terms: { term: [doc, count, doc, count, ...] } }, docs in `items` order. A count
 * is the weighted one times `unit`, each field's already evened out by that field's length, so a full
 * keyword list does not pay for a long body. The pairs are flat: nested [doc, tf] pairs make the file far larger.
 * `examples` is the usual number of words in the field of example questions, for `leavingOut`.
 */
export function buildPostings(items, vocab) {
  const short = shortWords(vocab);
  const said = pointers(items);
  const read = items.map((item) => [
    ...fields(item, said.get(item.meta.id)).map(([weight, text]) => [weight, catalogTokens(text, short)]),
    examples(exampleQuestions(item), short),
  ]);
  const usual = (read[0] ?? []).map((_, f) => read.reduce((n, own) => n + own[f][1].length, 0) / read.length);
  const terms = new Map();
  read.forEach((own, doc) => {
    const tf = new Map();
    own.forEach(([weight, words], f) => {
      const one = each(weight, words.length, usual[f]);
      for (const t of words) tf.set(t, (tf.get(t) ?? 0) + one);
    });
    for (const [term, n] of tf) {
      if (!terms.has(term)) terms.set(term, []);
      terms.get(term).push(doc, Math.max(1, Math.round(n * UNIT)));
    }
  });
  const names = [...terms.keys()].sort();
  return {
    schema: 1,
    unit: UNIT,
    examples: usual.at(-1) ?? 0,
    docs: items.map((i) => i.id),
    terms: Object.fromEntries(names.map((t) => [t, terms.get(t)])),
  };
}

/**
 * -> run(), with one example question of `item` taken out of `index` until it returns. For a measurement: a
 * question that is indexed finds its own item, which says nothing of the next person's words. The counts are
 * those of a build without the question, within one unit and but for the usual length.
 */
export function leavingOut(index, item, question, run) {
  const { docs, terms, unit, examples: usual } = index.postings;
  const doc = docs.indexOf(item.id);
  const asked = exampleQuestions(item);
  const [weight, before] = examples(asked, index.short);
  const [, after] = examples(asked.filter((q) => q !== question), index.short);
  const kept = new Set(after);
  const was = each(weight, before.length, usual);
  const now = each(weight, after.length, usual);
  const whole = new Map();
  for (const term of doc < 0 ? [] : before) {
    const pairs = terms[term];
    const at = pairs.findIndex((v, i) => i % 2 === 0 && v === doc);
    const count = Math.round(pairs[at + 1] - (was - (kept.has(term) ? now : 0)) * unit);
    whole.set(term, pairs);
    terms[term] = [...pairs.slice(0, at), ...(count > 0 ? [doc, count] : []), ...pairs.slice(at + 2)];
  }
  try {
    return run();
  } finally {
    for (const [term, pairs] of whole) terms[term] = pairs;
  }
}

/** { schema, items: { id: { siblings, links, bundles, parent, children } } }, empty parts left out. */
export function buildRelations(items, bundles) {
  const out = {};
  for (const item of items) {
    const m = item.meta;
    const links = Object.fromEntries(LINK_KEYS.filter((k) => m.links?.[k]?.length).map((k) => [k, m.links[k]]));
    const r = {
      siblings: (m.siblings ?? []).map((s) => s.id),
      links,
      bundles: bundles.filter((b) => b.bundle.members.some((x) => x.id === m.id)).map((b) => b.id).sort(),
      parent: m.parent ?? null,
      children: items.filter((c) => c.meta.parent === m.id).map((c) => c.id),
    };
    const kept = Object.entries(r).filter(([, v]) => v && (typeof v === "string" || Object.keys(v).length));
    if (kept.length) out[m.id] = Object.fromEntries(kept);
  }
  return { schema: 1, items: out };
}
