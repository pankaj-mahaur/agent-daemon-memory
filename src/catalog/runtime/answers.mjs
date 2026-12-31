// The text of the answers, the same for the CLI and the MCP tools. `say` holds the few words that
// differ between them: how to fetch an item and how to ask for its relations.
import { PRODUCT } from "../../product.mjs";
import { renderCatalogItem } from "../../mcp/render.mjs";
import { clearMatch } from "./clear-match.mjs";
import { search } from "./search.mjs";
import { listed, lookup, relatedOf, SERVED, servedData } from "./serve.mjs";
import { applyProfile, readFacts, readProfile } from "./profile.mjs";
import { detect } from "./detect.mjs";
import { rankBundles, recommend } from "./recommend.mjs";
import { installContext, installState, listInstalls } from "./installed.mjs";
import { logUse } from "./usage.mjs";

/** `search` holds the cards; `match` is the item text that may follow them, without its frame. */
export const CAPS = Object.freeze({ search: 6000, card: 420, list: 4000, match: 3500 });
const TIERS = ["core", "curated", "experimental"];

export const TOOL_WORDS = Object.freeze({
  get: (id) => `catalog_get id=${id}`,
  ref: (id) => `catalog_get ${id}`,
  related: (id) => `catalog_list what=related of=${id}`,
  wider: "catalog_list what=categories",
  part: (id, part, page) => `catalog_get id=${id} part=${part} page=${page}`,
});

const line = (s, max) => {
  const one = String(s).replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};
export const size = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);

/** Lines up to `max` characters; the ones that don't fit are counted, not cut. */
function within(head, rows, tail, max) {
  const out = [...head];
  let used = [...head, ...tail].join("\n").length;
  let left = rows.length;
  for (const row of rows) {
    if (used + row.length + 1 > max - 40) break;
    out.push(row);
    used += row.length + 1;
    left--;
  }
  if (left) out.push(`(${left} more not shown)`);
  return [...out, ...tail].join("\n");
}

/** The facts a search may lift with: only what is already cached, never a new look at the tree. */
export function cachedFacts(cwd, { env, dataDir }) {
  if (!cwd) return {};
  try {
    const facts = readFacts(cwd, { env, dataDir });
    return facts ? { stack: applyProfile(facts, readProfile(cwd, { env, dataDir })).stack.map((t) => t.tag) } : {};
  } catch {
    return {};
  }
}

const top = (counts) => Object.entries(counts).sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1))[0];

function cardText(c, n) {
  const refs = c.size.refs ? `+${size(c.size.refs)} refs` : "";
  const extra = [c.not_for && `not for: ${c.not_for}`, c.siblings.length && `siblings: ${c.siblings.join(", ")}`].filter(Boolean).join(". ");
  const head = `${n} ${c.id} | ${c.kind} | ${c.category}/${c.sub} | ${c.tier} v${c.version} | ${size(c.size.body)}${refs} | ${c.cost}${c.warning ? ` | WARNING: ${c.warning}` : ""}`;
  const room = CAPS.card - head.length - 8;
  const more = extra ? line(extra, Math.min(180, room)) : "";
  return [head, `  ${line(c.summary, Math.max(40, room - more.length))}`, ...(more ? [`  ${more}`] : [])].join("\n");
}

/** One served item as every reader gets it: refused, checked against the version lock, headed. */
function itemText(index, id, options) {
  const found = lookup(index, id);
  if (found.refused) throw new Error(found.refused);
  return renderCatalogItem({ ...found, related: relatedOf(index, id) }, options);
}

/** The beginning of the text of a search's clear match, or null: what catalog_get would refuse, or has a gate, brings none, and no search fails for it. */
function matchText(index, opts, cards, say) {
  const id = clearMatch(index, opts, cards);
  if (!id) return null;
  try {
    return index.item(id).meta.gate?.length ? null : { id, text: itemText(index, id, { beginning: CAPS.match, say }) };
  } catch {
    return null;
  }
}

/** `opts` are search()'s; `cwd` lets the project's cached facts lift; `text` adds the text of a clear match. */
export function searchAnswer(index, opts, { cwd, env = process.env, say = TOOL_WORDS, now, text = false } = {}) {
  const facts = cachedFacts(cwd, { env, dataDir: index.dir });
  const found = search(index, { ...opts, facts });
  const asked = line(opts.query, 80);
  const match = text ? matchText(index, opts, found.cards, say) : null;
  if (found.status !== "more-words") {
    logUse(index, { e: found.status === "no-match" ? "empty" : "search", id: match?.id, n: found.cards.length, ids: found.cards.map((c) => c.id) }, { cwd, env, now });
  }
  if (found.status === "more-words") return `catalog: give me more words: "${asked}" has none to search for.`;
  if (found.status === "no-match") return `catalog: no confident match for "${asked}". Try other words or a wider filter, or ${say.wider}.`;
  const stack = opts.stack?.length ? opts.stack : (facts.stack ?? []);
  const scope = [opts.include?.includes("experimental") || opts.experimental ? "core+curated+experimental" : "core+curated", stack.length ? `stack ${stack.slice(0, 4).join(", ")}` : ""].filter(Boolean).join(", ");
  const narrow = ["category", "stack", "kind"].map((k) => [k, top(found.facets[k])]).filter(([, t]) => t).map(([k, [v, n]]) => `${k}=${v} (${n})`).join(" | ");
  const cards = within(
    [`catalog: ${found.cards.length} of ${found.total} for "${asked}" (${scope}). narrow: ${narrow}`],
    found.cards.map((c, i) => cardText(c, i + 1)),
    [`more: ${say.get("<id>")} | related: ${say.related("<id>")}`],
    CAPS.search,
  );
  return match ? `${cards}\n\n1 is a clear match, so its text follows:\n${match.text}` : cards;
}

/** One part of one served item. An item that is not served is an error, so a caller never takes the refusal for its text. */
export function getAnswer(index, { id, part = "body", page = 1 }, { say = TOOL_WORDS, cwd, env = process.env, now } = {}) {
  const answer = itemText(index, id, { part, page, say });
  // A load is the whole text, counted once: not its card, not its later pages.
  if (part === "body" && page === 1) logUse(index, { e: "get", id }, { cwd, env, now });
  return answer;
}

const byShelf = (a, b) => (a.status === "accepted" ? 0 : 1) - (b.status === "accepted" ? 0 : 1) || TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || (`${a.sub} ${a.id}` < `${b.sub} ${b.id}` ? -1 : 1);

export function itemRow(row) {
  const siblings = row.siblings.length ? ` | siblings: ${row.siblings.join(", ")}` : "";
  const old = row.status === "accepted" ? "" : ` | WARNING: ${row.status}`;
  return `${row.id} | ${row.kind} | ${row.tier} | ${line(row.summary, 140)}${siblings}${old}`;
}

export function categoryRows(index, category, include = []) {
  return listed(index, include).filter((r) => r.category === category).sort(byShelf);
}

/** The shelves with the categories that have something to show, as lines. */
export function shelfLines(index, include = []) {
  const { shelves, categories } = index.data("taxonomy.json");
  const count = new Map();
  for (const row of listed(index, include)) count.set(row.category, (count.get(row.category) ?? 0) + 1);
  return shelves.flatMap((shelf) => {
    const used = shelf.categories.filter((c) => count.has(c));
    return used.length ? [`${shelf.title}:`, ...used.map((c) => `  ${c} (${count.get(c)}) ${categories[c].title}: ${categories[c].blurb}`)] : [];
  });
}

/** Accepted bundles, with the members that can be shown. */
export function servedBundles(index) {
  return index.data("bundles.json").bundles.filter((b) => b.status === "accepted");
}

const members = (index, bundle) => bundle.members.filter(({ id }) => !index.byId.has(id) || SERVED.includes(index.byId.get(id).status));
/** A member as a bundle's line names it; one on demand is not installed with the bundle. */
const memberText = (m) => (m.on_demand ? `${m.id} (on demand)` : m.optional ? `${m.id} (optional)` : m.id);

export const bundleRow = (index, b) => `${b.id} | ${line(b.summary, 140)} | members: ${members(index, b).map(memberText).join(", ")}`;

/** The project's facts with the user's profile on top. detect() looks again only when its fingerprint moved. */
export const projectFacts = (index, cwd, env = process.env) => applyProfile(detect(cwd, { env, dataDir: index.dir }), readProfile(cwd, { env, dataDir: index.dir }));

const tagText = (list) => list.map((t) => (t.confirmed === false ? `${t.tag} (unconfirmed)` : t.tag)).join(", ") || "nothing detected";
// Cut: these lines head an answer, and the head of one is never counted out.
const factLines = (facts) => [line(`stack: ${tagText(facts.stack)}`, 300), line(`field: ${tagText(facts.field)}`, 300)];

/** What the project looks like and the bundles that fit it. */
export function projectLines(index, cwd, { env = process.env } = {}) {
  const facts = projectFacts(index, cwd, env);
  const ranked = rankBundles(servedBundles(index), facts, { vocab: index.data("vocab.json") });
  return [
    ...factLines(facts),
    ...(ranked.length ? ["bundles that fit:", ...ranked.map((r) => `  ${bundleRow(index, r.bundle)}\n    why: ${r.reason}`)] : ["no bundle fits"]),
  ];
}

/** At most 3 bundles that fit, why, and the user's own install command for each. Installs nothing. */
export function suggestAnswer(index, { cwd, env = process.env, say = TOOL_WORDS } = {}) {
  if (!cwd) return "catalog suggest\nThe server is not bound to a project folder.";
  const data = servedData(index);
  const facts = projectFacts(index, cwd, env);
  const head = ["catalog suggest", ...factLines(facts)];
  const fit = recommend(facts, data).bundles;
  if (!fit.length) return [...head, "No reviewed bundle fits this project."].join("\n");
  const summary = new Map(data.bundles.map((b) => [b.id, b.summary]));
  const rows = fit.flatMap(({ id, reason, members: all }, i) => [
    `${i + 1} ${id} | ${line(summary.get(id), 140)} | members: ${all.map(memberText).join(", ")}`,
    `  why: ${reason}`,
    `  install: npx -y ${PRODUCT.package}@${index.version} catalog install --bundle ${id}`,
  ]);
  const tail = [
    `No install is needed: read an item with ${say.get("<id>")} and use it now.`,
    "Installing is the user's own command, in their own terminal: don't run it and don't wait for it. Nothing was installed.",
  ];
  return within(head, rows, tail, CAPS.list);
}

const relatedLines = (related) => [
  related.siblings.length && `siblings: ${related.siblings.join(", ")}`,
  ...Object.entries(related.links).map(([k, v]) => `${k}: ${v.join(", ")}`),
  related.bundles.length && `bundles: ${related.bundles.join(", ")}`,
  related.parent && `parent: ${related.parent}`,
  related.children.length && `children: ${related.children.join(", ")}`,
].filter(Boolean);

function tagLines(index, include) {
  const rows = listed(index, include);
  return ["stack", "field", "phase", "form"].map((axis) => {
    const count = new Map();
    for (const row of rows) for (const tag of row.tags[axis]) count.set(tag, (count.get(tag) ?? 0) + 1);
    return `${axis}: ${[...count].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)).map(([tag, n]) => `${tag} (${n})`).join(", ") || "-"}`;
  });
}

export function listAnswer(index, { what, of, limit = 40 }, { cwd, env = process.env, say = TOOL_WORDS, include = [] } = {}) {
  const answer = (title, rows) => (rows.length ? within([`catalog ${title}`], rows.slice(0, limit), [], CAPS.list) : `catalog ${title}\n(nothing to show)`);
  if (what === "categories") {
    if (!of) return answer("categories", shelfLines(index, include));
    return answer(`category ${line(of, 40)}`, categoryRows(index, of, include).map(itemRow));
  }
  if (what === "tags") return answer("tags", tagLines(index, include));
  if (what === "bundles") return answer("bundles", servedBundles(index).map((b) => bundleRow(index, b)));
  if (what === "installed") {
    if (!cwd) return "catalog installed\nThe server is not bound to a project folder.";
    const ctx = installContext({ index, cwd, env });
    return answer("installed", listInstalls(ctx).map((i) => `${i.as} | ${i.id} | ${i.kind} | ${i.scope} | ${i.host} | v${i.version} | ${installState(ctx, i).state}`));
  }
  if (what === "project") {
    if (!cwd) return "catalog project\nThe server is not bound to a project folder.";
    return answer("project", projectLines(index, cwd, { env }));
  }
  if (!of) throw new Error("what=related needs of=<item id>");
  const found = lookup(index, of);
  if (found.refused) throw new Error(found.refused);
  return answer(`related to ${of} (${say.get("<id>")})`, relatedLines(relatedOf(index, of)));
}
