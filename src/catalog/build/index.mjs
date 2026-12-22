// What search reads: one card per item, BM25F postings and the relations between items.
import { hostLimited } from "../runtime/hosts.mjs";
import { catalogTokens, shortWords } from "../runtime/tokens.mjs";
import { ATTACHABLE, LINK_KEYS } from "./schema.mjs";

const TIER_PRIOR = { core: 1.15, curated: 1, experimental: 0.8 };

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

// Counts are stored in quarters: the body's weight stays a whole number, and decimals would take a
// third of the postings file.
const UNIT = 4;

/** The fields search weighs, with their BM25F weights. */
function fields(item) {
  const m = item.meta;
  const lines = item.body.replace(/<<(?:item|shipped):([a-z0-9-]+)>>/g, "$1").split("\n");
  const heading = (l) => /^#{1,6} /.test(l);
  return [
    [5, `${m.title} ${m.id}`],
    // The words people use for the job: written for search, so they weigh more than prose about it.
    [4, (m.keywords ?? []).join(" ")],
    [3, [m.summary, ...m.tags.phase, ...m.tags.stack, ...m.tags.field, ...m.tags.form].join(" ")],
    [2, [m.description ?? "", ...(m.use_when ?? []), ...lines.filter(heading)].join("\n")],
    // A long body names many things its item is not about.
    [0.25, lines.filter((l) => !heading(l)).join("\n")],
  ];
}

/**
 * { schema, unit, docs, len, avgdl, df, terms: { term: [doc, count, doc, count, ...] } }, docs in
 * `items` order, each count the weighted one times `unit`. The pairs are flat: nested [doc, tf] pairs put 800 items past the 1.5 MiB cap.
 */
export function buildPostings(items, vocab) {
  const short = shortWords(vocab);
  const terms = new Map();
  const len = items.map((item, doc) => {
    const tf = new Map();
    for (const [weight, text] of fields(item)) {
      for (const t of catalogTokens(text, short)) tf.set(t, (tf.get(t) ?? 0) + weight * UNIT);
    }
    let total = 0;
    for (const [term, n] of tf) {
      if (!terms.has(term)) terms.set(term, []);
      terms.get(term).push(doc, n);
      total += n;
    }
    return total;
  });
  const names = [...terms.keys()].sort();
  return {
    schema: 1,
    unit: UNIT,
    docs: items.map((i) => i.id),
    len,
    avgdl: len.length ? Number((len.reduce((a, b) => a + b, 0) / len.length).toFixed(2)) : 0,
    df: Object.fromEntries(names.map((t) => [t, terms.get(t).length / 2])),
    terms: Object.fromEntries(names.map((t) => [t, terms.get(t)])),
  };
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
