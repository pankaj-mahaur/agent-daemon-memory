// Planned items: written, but left for a later release. catalog/planned.json lists them, so that other
// items may point to them already without their sources changing when one ships. This file alone knows what a
// planned id is: the checks ask it what may point to one, and what ships has gone through `withoutPlanned`.
import { arr, obj, stringsOf, textsOf } from "./lint-common.mjs";
import { findTokens, resolveTokens } from "./render.mjs";
import { validateMeta } from "./schema.mjs";

/** id -> title. An entry whose item is in the tree counts for nothing, so what ships never depends on it. */
export function plannedOf({ planned, items }) {
  const here = new Set(items.map((i) => i.id));
  return new Map(arr(obj(planned).items).map(obj).filter((p) => !here.has(p.id)).map((p) => [p.id, p.title]));
}

/** Every id an item names where a planned one may stand; `links.requires` and the like are needs, and no place for one. */
const softIds = ({ meta, trigger, ...item }) => [
  ...arr(meta?.not_for).map((n) => obj(n).use),
  ...arr(meta?.siblings).map((s) => obj(s).id),
  ...arr(obj(meta?.links).pairs_with),
  meta?.parent,
  ...textsOf(item).flatMap(([, text]) => findTokens(text)).filter((t) => t.kind === "item").map((t) => t.name),
  ...arr(obj(trigger).cases).map((c) => obj(c).competitor),
];

/** The entries that have to go, as [id, message]: their item ships now, the id is taken, or nothing points to it. */
export function staleEntries(tree) {
  const planned = plannedOf(tree);
  const named = new Set(tree.items.flatMap(softIds));
  return arr(obj(tree.planned).items).map((p) => obj(p).id).flatMap((id) => {
    if (!planned.has(id)) return [["planned.json", `${id} is an item now: delete its entry`]];
    const taken = [
      [Object.hasOwn(tree.renames, id), "an old name in renames.json"],
      [tree.bundles.some((b) => b.id === id), "a bundle"],
      [Object.hasOwn(tree.shippedNames.names, id), "a shipped name"],
    ].find(([is]) => is);
    if (taken) return [["planned.json", `${id} is ${taken[1]}: it cannot be planned`]];
    return named.has(id) ? [] : [["planned.json", `nothing points to ${id}: delete its entry`]];
  });
}

/** What stands for a link to a planned item: its title, and that it is not there. Inside parentheses it opens none of its own. */
const inWords = (title, before) => (before.lastIndexOf("(") > before.lastIndexOf(")") ? `"${title}", not in the catalog yet` : `"${title}" (not in the catalog yet)`);

/**
 * The item as it ships: no reference to a planned item, and its links in the text as words. `words(title, before)`
 * gives those; `before` is the line up to the link.
 */
export function withoutPlanned(item, planned, words = inWords) {
  if (!planned.size) return item;
  const text = (md) => resolveTokens(md, {
    item: (id, before) => (planned.has(id) ? words(planned.get(id), before) : `<<item:${id}>>`),
    shipped: (name) => `<<shipped:${name}>>`,
  });
  const { parent, ...meta } = item.meta;
  if (parent !== undefined && !planned.has(parent)) meta.parent = parent;
  // The one place in plain text where the checks ask for an id: "Not for <other case>, use <sibling>."
  meta.summary = meta.summary.replace(/, use ([a-z0-9-]+)\./g, (said, id) => (planned.has(id) ? "." : said));
  if (meta.not_for) meta.not_for = meta.not_for.map((n) => (planned.has(n.use) ? { ...n, use: null } : n));
  if (meta.siblings) meta.siblings = meta.siblings.filter((s) => !planned.has(s.id));
  if (meta.links?.pairs_with) meta.links = { ...meta.links, pairs_with: meta.links.pairs_with.filter((id) => !planned.has(id)) };
  return { ...item, meta, itemMd: text(item.itemMd), body: text(item.body), refs: Object.fromEntries(Object.entries(item.refs).map(([name, ref]) => [name, text(ref)])) };
}

/** The item as search reads it: a link to a planned item is no word of this one. */
export const forSearch = (item, planned) => withoutPlanned(item, planned, () => " ");

/** The keys whose strings a reader sees as words, in meta.json, a bundle and the taxonomy. */
const PROSE = /(?:^|\.)(?:title|summary|description|use_when|text|note|keywords|purpose|why|in|out|stop|blurb|subs)(?:\.|$)/;

/**
 * Where the text that ships still names a planned item in plain words, as [id, message]. An id with a hyphen counts as a
 * whole word anywhere; one ordinary word only in backticks or after "use", "run", "see" or "with".
 */
export function plainMentions(tree) {
  const planned = plannedOf(tree);
  const ids = [...planned.keys()].filter((id) => /^[a-z0-9-]+$/.test(id));
  if (!ids.length) return [];
  const oneOf = (list) => list.join("|") || "(?!)";
  const [joined, single] = [oneOf(ids.filter((id) => id.includes("-"))), oneOf(ids.filter((id) => !id.includes("-")))];
  // `name.md` is a file, and `a-name-b` another word.
  const end = "(?![\\w-]|\\.[a-z0-9])";
  const names = new RegExp(`(?<![\\w-])(${joined})${end}|\`(${single})\`|\\b(?:use|run|see|with)\\s+(${single})${end}`, "gi");
  const hits = [];
  const scan = (id, file, line, text) => {
    for (const m of text.matchAll(names)) hits.push([id, `${file}:${line}: names the planned item ${(m[1] ?? m[2] ?? m[3]).toLowerCase()} in plain text: reword it, or link it in the text`]);
  };
  const scanJson = (id, file, shown) => {
    const lines = tree.files.get(file)?.toString("utf8").split("\n") ?? [];
    for (const [path, text] of stringsOf(shown)) {
      if (!PROSE.test(path)) continue;
      const key = path.split(".").findLast((k) => !/^\d+$/.test(k));
      const at = [JSON.stringify(text), `"${key}"`].map((part) => lines.findIndex((l) => l.includes(part))).find((n) => n >= 0) ?? 0;
      scan(id, file.split("/").at(-1), at + 1, text);
    }
  };
  for (const item of tree.items) {
    if (!item.meta || item.itemMd === undefined || validateMeta(item.meta).length) continue;
    const shown = forSearch(item, planned);
    scanJson(item.id, `items/${item.category}/${item.id}/meta.json`, shown.meta);
    for (const [file, text] of textsOf(shown)) text.split("\n").forEach((line, i) => scan(item.id, file, i + 1, line));
  }
  for (const { id, bundle } of tree.bundles) scanJson(id, `bundles/${id}.json`, bundle);
  scanJson("taxonomy.json", "taxonomy.json", tree.taxonomy);
  return hits;
}
