// buildCatalog(srcDir): sources in, bytes out. Writes nothing; any finding aborts the whole build.
// The same tree and version always give the same content (sorted keys, codepoint order, no clock),
// and on one Node build the same bytes: the packed files' compressed bytes are its zlib's.
import fs from "node:fs";
import { canonicalJson } from "../../memory-install/ledger2.mjs";
import { loadCatalog } from "./load.mjs";
import { LIMITS, LINK_KEYS, SKILL_LIKE, validateBundle, validateEvalExempt, validateMeta, validatePlanned, validateRenames } from "./schema.mjs";
import { capFindings, sizeFindings } from "./caps.mjs";
import { buildLock, checkLock, itemSha, sha256 } from "./lock.mjs";
import { findTokens, renderSkillMd } from "./render.mjs";
import { buildPostings, buildRelations, card, sizeOf } from "./index.mjs";
import { buildNotices } from "./notices.mjs";
import { buildFallback } from "./fallback.mjs";
import { arr, obj } from "./lint-common.mjs";
import { injectionFindings } from "./lint-text.mjs";
import { forSearch, plannedOf, withoutPlanned } from "./planned.mjs";
import { LINE_BREAKS } from "../runtime/hosts.mjs";
import { isPacked, pack } from "../runtime/packed.mjs";

/** The version the published package carries; the only thing in the output that is not from the tree. */
export const packageVersion = () => JSON.parse(fs.readFileSync(new URL("../../../package/package.json", import.meta.url), "utf8")).version;

export class CatalogError extends Error {
  constructor(findings) {
    super(`catalog build failed:\n${findings.map((f) => `  ${f.rule} ${f.id}: ${f.message}`).join("\n")}`);
    this.name = "CatalogError";
    this.findings = findings;
  }
}

/** What the build itself depends on: names that agree, places that exist, links that resolve. */
export function treeFindings(tree) {
  const found = [...tree.findings];
  const add = (rule, id, message) => found.push({ rule, id, message });
  const ids = new Set(tree.items.map((i) => i.id));
  const planned = plannedOf(tree);
  /** A place that may point to an item of a later release too. */
  const mayPoint = (id) => ids.has(id) || planned.has(id);
  const bundleIds = new Set(tree.bundles.map((b) => b.id));
  const seen = new Set();
  const unique = (id) => (seen.has(id) ? add("CK-13", id, `${id} is used twice`) : seen.add(id));
  for (const f of validateRenames(tree.renames)) add(f.rule, "renames.json", f.message);
  for (const f of validatePlanned(tree.planned)) add(f.rule, "planned.json", f.message);
  for (const f of validateEvalExempt(tree.evalExempt)) add(f.rule, "eval-exempt.json", f.message);
  for (const { id } of arr(obj(tree.evalExempt).items).map(obj)) if (!ids.has(id)) add("CK-91", "eval-exempt.json", `${id} is not an item: delete its entry`);

  for (const item of tree.items) {
    const { id, meta, front } = item;
    unique(id);
    if (!meta || item.itemMd === undefined) continue;
    const shape = validateMeta(meta);
    for (const f of shape) add(f.rule, id, f.message);
    if (meta.id !== id) add("CK-10", id, `meta.id ${meta.id} does not match the folder ${id}`);
    if (front.name !== id) add("CK-10", id, `item.md name ${front.name} does not match the folder ${id}`);
    if (front.description !== undefined && front.description !== meta.description) add("CK-40", id, "item.md description differs from meta.json");
    if (meta.category !== item.category) add("CK-31", id, `category folder ${item.category} does not match meta.category ${meta.category}`);
    const subs = tree.taxonomy.categories[meta.category]?.subs;
    if (!subs) add("CK-31", id, `${meta.category} is not a category`);
    else if (!Object.hasOwn(subs, meta.sub)) add("CK-31", id, `${meta.sub} is not a sub of ${meta.category}`);
    // A value is written on one line of an installed file's front matter: a break in it would add keys.
    for (const [key, value] of Object.entries(front)) if (LINE_BREAKS.test(String(value))) add("CK-23", id, `item.md front matter ${key} is not one line`);
    if (shape.length) continue;

    const needs = LINK_KEYS.filter((k) => k !== "pairs_with").flatMap((k) => meta.links?.[k] ?? []);
    const points = [...(meta.links?.pairs_with ?? []), ...(meta.siblings ?? []).map((s) => s.id), ...(meta.not_for ?? []).map((n) => n.use).filter(Boolean)];
    for (const to of [...needs.filter((x) => !ids.has(x)), ...points.filter((x) => !mayPoint(x))]) add("CK-51", id, `${to} is not an item`);
    if (meta.parent && !mayPoint(meta.parent)) add("CK-53", id, `parent ${meta.parent} is not an item`);
    for (const [file, text] of [["item.md", item.itemMd], ...Object.entries(item.refs).map(([name, ref]) => [`references/${name}.md`, ref])]) {
      for (const t of findTokens(text)) {
        const known = t.kind === "item" ? mayPoint(t.name) : Object.hasOwn(tree.shippedNames.names, t.name);
        if (!known) add("CK-50", id, `${file}: <<${t.kind}:${t.name}>> does not resolve`);
      }
    }
  }

  for (const { id, bundle } of tree.bundles) {
    unique(id);
    if (!bundle) continue;
    const shape = validateBundle(bundle);
    for (const f of shape) add(f.rule, id, f.message);
    if (bundle.id !== id) add("CK-10", id, `id ${bundle.id} does not match the file name`);
    // A member is an item, or a shipped name, which counts as a member too.
    if (!shape.length) for (const m of bundle.members) if (!ids.has(m.id) && !Object.hasOwn(tree.shippedNames.names, m.id)) add("CK-94", id, `member ${m.id} is not an item`);
  }
  for (const id of Object.keys(tree.renames)) if (ids.has(id) || bundleIds.has(id)) add("CK-89", id, "an old name in renames.json is still in use");

  const source = [...tree.files.values()].reduce((n, b) => n + b.length, 0);
  if (source > LIMITS.sourceBytes) add("CK-06", "catalog", `the source tree is ${source} bytes (at most ${LIMITS.sourceBytes})`);
  return found;
}

const oneLine = (value) => `${canonicalJson(value)}\n`;
const tally = (items, key) => {
  const out = {};
  for (const i of items) out[i.meta[key]] = (out[i.meta[key]] ?? 0) + 1;
  return out;
};

function indexMd(tree, lock) {
  const out = ["# Catalog index", "", "Generated by scripts/build-catalog.mjs. Do not edit.", "", `Version ${lock.catalog_version}. Items: ${tree.items.length}. Bundles: ${tree.bundles.length}.`];
  const cell = (s) => String(s).replace(/\|/g, "\\|");
  for (const shelf of tree.taxonomy.shelves) {
    const used = shelf.categories.filter((c) => tree.items.some((i) => i.meta.category === c));
    if (!used.length) continue;
    out.push("", `## ${shelf.title}`);
    for (const category of used) {
      out.push("", `### ${tree.taxonomy.categories[category].title}`, "", "| id | kind | tier | status | version | sha8 | summary |", "|---|---|---|---|---|---|---|");
      for (const { id, meta } of tree.items.filter((i) => i.meta.category === category)) {
        out.push(`| ${id} | ${meta.kind} | ${meta.tier} | ${meta.status} | ${meta.version} | ${lock.items[id].sha.slice(0, 8)} | ${cell(meta.summary)} |`);
      }
    }
  }
  const sets = Object.entries(lock.bundles);
  if (sets.length) {
    out.push("", "## Bundles", "", "| id | version | sha8 |", "|---|---|---|");
    for (const [id, b] of sets) out.push(`| ${id} | ${b.version} | ${b.sha.slice(0, 8)} |`);
  }
  return `${out.join("\n")}\n`;
}

/**
 * -> { files: Map<path, Buffer> (the shipped data), committed: Map<name, Buffer> (the generated files
 * kept in catalog/), fallback: Map<name, text> (the router's grep files), credits (the public page kept in docs/),
 * lock, index: { rows, postings, relations } }. Throws CatalogError.
 */
export function buildCatalog(srcDir, { version = packageVersion(), screen = true } = {}) {
  const tree = loadCatalog(srcDir);
  // `screen: false` is for the checker, which reports the same text under its own rule.
  const broken = [...treeFindings(tree), ...(screen ? injectionFindings(tree.items.filter((i) => i.itemMd !== undefined), tree) : [])];
  if (broken.length) throw new CatalogError(broken);
  const { items, bundles } = tree;
  const capped = capFindings(tree);
  if (capped.length) throw new CatalogError(capped);

  const sizes = new Map(items.map((i) => {
    const s = sizeOf(i);
    return [i.id, s.body + s.refs];
  }));
  const { taxonomy, vocab, synonyms, detectRules, renames, planned, evalExempt, shippedNames, licenses } = tree;
  const lock = buildLock({ items, bundles, sizes, version, data: { taxonomy, vocab, synonyms, detectRules, renames, planned, evalExempt, shippedNames, licenses } });
  const notices = buildNotices(items, tree.licenses);
  const stale = [
    ...checkLock(lock, tree.released, { renames: tree.renames, since: Object.fromEntries(items.map((i) => [i.id, i.meta.since])) }),
    ...notices.findings,
  ];
  if (stale.length) throw new CatalogError(stale);

  // From here on an item is what a reader gets of it. Its hash stays the source's: an item that ships later changes
  // what others show, and is no new version of them.
  const later = plannedOf(tree);
  const shown = items.map((i) => withoutPlanned(i, later));

  // Proves every item that installs as a skill still renders; the token targets were checked above.
  for (const item of shown) {
    if (SKILL_LIKE.includes(item.meta.kind) && item.meta.kind !== "agent") renderSkillMd(item, { host: "claude-code", sha: lock.items[item.id].sha });
  }

  const rows = shown.map((i) => card(i, lock.items[i.id].sha, later.size ? itemSha(i) : undefined));
  const postings = buildPostings(items.map((i) => forSearch(i, later)), tree.vocab);
  const relations = buildRelations(shown, bundles);

  const out = {
    "rows.jsonl": rows.map(oneLine).join(""),
    "postings.json.gz": oneLine(postings),
    "relations.json": oneLine(relations),
    "bundles.json": oneLine({ schema: 1, bundles: [...bundles].sort((a, b) => (a.id < b.id ? -1 : 1)).map((b) => b.bundle) }),
    "taxonomy.json": oneLine(tree.taxonomy),
    "vocab.json": oneLine(tree.vocab),
    "synonyms.json": oneLine(tree.synonyms),
    "renames.json": oneLine(tree.renames),
    "detect-rules.json": oneLine(tree.detectRules),
    "shipped-names.json": oneLine(tree.shippedNames),
    "notices/THIRD_PARTY_NOTICES.md": notices.text,
  };
  for (const [spdx, text] of Object.entries(notices.licenses)) out[`notices/licenses/${spdx}.txt`] = text;
  // One shard per category, so a content release touches few files. `body` is the whole item.md:
  // with `meta` and `refs` it is what the card's text hash covers, so a served item can be checked. `eval` is
  // the source tree's bookkeeping: nothing reads it from a shard, and the hash leaves it out.
  for (const item of shown) {
    const name = `shards/${item.meta.category}.jsonl.gz`;
    const { eval: _, ...meta } = item.meta;
    out[name] = (out[name] ?? "") + oneLine({ id: item.id, meta, body: item.itemMd, refs: item.refs });
  }

  // A name that ends .gz ships packed; every hash below is of the bytes as they ship.
  const files = new Map(Object.entries(out).map(([name, text]) => [name, isPacked(name) ? pack(text) : Buffer.from(text, "utf8")]));
  const sorted = (map) => new Map([...map].sort(([a], [b]) => (a < b ? -1 : 1)));
  const shipped = sorted(files);
  files.set("catalog.json", Buffer.from(oneLine({
    schema: 1,
    catalogVersion: version,
    builtFrom: lock.tree_sha,
    counts: { items: items.length, bundles: bundles.length, kind: tally(items, "kind"), tier: tally(items, "tier"), status: tally(items, "status") },
    files: Object.fromEntries([...shipped].map(([name, bytes]) => [name, sha256(bytes)])),
  })));
  files.set("SHA256SUMS", Buffer.from([...sorted(files)].map(([name, bytes]) => `${sha256(bytes)}  ${name}\n`).join("")));
  const fallback = buildFallback({ ...tree, items: shown });
  const large = [...sizeFindings(files), ...fallback.findings];
  if (large.length) throw new CatalogError(large);

  const committed = new Map(Object.entries({
    "catalog.lock.json": `${JSON.stringify(lock, null, 2)}\n`,
    "INDEX.md": indexMd({ ...tree, items: shown }, lock),
    "THIRD_PARTY_NOTICES.md": notices.text,
  }).map(([name, text]) => [name, Buffer.from(text, "utf8")]));
  return { files: sorted(files), committed, fallback: fallback.files, credits: notices.credits, lock, index: { rows, postings, relations } };
}
