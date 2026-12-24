// Which bundles fit a project's facts. Facts only raise a bundle: nothing here hides an item or
// installs anything.

import fs from "node:fs";
import path from "node:path";
import { detect } from "./detect.mjs";
import { CATALOG_DATA_DIR, applyProfile, entriesOf, parseJson, readProfile } from "./profile.mjs";
import { isPacked, unpack } from "./packed.mjs";

export const DEFAULT_BUNDLE = "core-discipline";
const MAX_BUNDLES = 3;
const MAX_ITEMS = 12;
const GONE = ["retired", "superseded", "deprecated"];

/** An unconfirmed field counts half. `weights` is one map over both axes; the bundle's `fit` says which. */
export function scoreBundle(bundle, facts, vocab = {}) {
  const found = { stack: new Map(facts.stack.map((t) => [t.tag, t])), field: new Map(facts.field.map((t) => [t.tag, t])) };
  let sure = 0;
  let unsure = 0;
  const matched = [];
  for (const [tag, weight] of Object.entries(bundle.detect?.weights ?? {})) {
    const named = ["stack", "field"].find((axis) => bundle.fit?.[axis]?.includes(tag));
    const axis = named ?? (vocab.stack?.includes(tag) ? "stack" : "field");
    const t = found[axis].get(tag);
    if (!t) continue;
    const confirmed = axis === "stack" || t.confirmed === true;
    if (confirmed) sure += weight * t.score;
    else unsure += weight * 0.5 * t.score;
    matched.push({ tag, confirmed, profile: t.evidence?.[0] === "profile" });
  }
  return { score: Math.round((sure + unsure) * 1000) / 1000, sure, matched };
}

const reasonOf = (matched) => {
  const sure = matched.filter((m) => m.confirmed && !m.profile).map((m) => m.tag);
  const own = matched.filter((m) => m.profile).map((m) => m.tag);
  const unsure = matched.filter((m) => !m.confirmed).map((m) => m.tag);
  return [sure.length ? `detected ${sure.join(", ")}` : "", own.length ? `from the project's profile: ${own.join(", ")}` : "", unsure.length ? `maybe ${unsure.join(", ")} (unconfirmed)` : ""].filter(Boolean).join("; ");
};

const added = (bundle) => bundle.members.filter((m) => !m.optional && !m.on_demand);

/**
 * At most 3 bundles. The default one comes first while nothing is installed. A bundle that reaches its
 * `detect.min` on confirmed facts alone ranks above one that needed an unconfirmed field.
 * `installed` holds item ids; a bundle with nothing left to add is left out.
 */
export function rankBundles(bundles, facts, { vocab, installed = [] } = {}) {
  const have = new Set(installed);
  const open = bundles.filter((b) => !GONE.includes(b.status) && !(have.size && added(b).every((m) => have.has(m.id))));
  const ranked = open
    .filter((b) => b.detect)
    .map((bundle) => ({ bundle, ...scoreBundle(bundle, facts, vocab) }))
    .filter((r) => r.score >= r.bundle.detect.min - 1e-9)
    .map((r) => ({ bundle: r.bundle, score: r.score, firm: r.sure >= r.bundle.detect.min - 1e-9, reason: reasonOf(r.matched) }))
    .sort((a, b) => b.firm - a.firm || b.score - a.score || (a.bundle.id < b.bundle.id ? -1 : 1));
  const first = have.size ? null : open.find((b) => b.id === DEFAULT_BUNDLE);
  const head = first ? [{ bundle: first, score: scoreBundle(first, facts, vocab).score, reason: "default for a project with nothing installed" }] : [];
  return [...head, ...ranked.filter((r) => r.bundle !== first)].slice(0, MAX_BUNDLES).map(({ bundle, score, reason }) => ({ bundle, score, reason }));
}

/** `data` is loadCatalogData's. → the shape `catalog recommend --json` prints. */
export function recommend(facts, data, { installed = [] } = {}) {
  const ranked = rankBundles(data.bundles, facts, { vocab: data.vocab, installed });
  const have = new Set(installed);
  const items = new Map();
  for (const { bundle, reason } of ranked) {
    for (const { id } of added(bundle)) {
      const item = data.items.get(id);
      if (item && !have.has(id) && !items.has(id) && items.size < MAX_ITEMS) items.set(id, { id, category: item.category, kind: item.kind, delivery: item.delivery, reason });
    }
  }
  const picked = [...items.values()].sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return {
    schema: 1,
    catalogVersion: data.catalogVersion,
    treeSha: data.treeSha,
    facts,
    bundles: ranked.map(({ bundle, score, reason }) => ({
      id: bundle.id,
      score,
      reason,
      members: bundle.members.map((m) => ({
        id: m.id,
        // A member with no item is a skill the product already ships.
        kind: data.items.get(m.id)?.kind ?? "skill",
        delivery: data.items.get(m.id)?.delivery ?? "shipped",
        why: m.why,
        optional: m.optional === true,
        ...(m.on_demand ? { on_demand: true } : {}),
      })),
    })),
    items: picked,
    listingCost: picked.reduce((n, i) => n + (i.delivery === "listed" ? data.items.get(i.id).description.length : 0), 0),
  };
}

const readText = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
const readPacked = (file) => {
  try {
    return unpack(fs.readFileSync(file)).toString("utf8");
  } catch {
    return "";
  }
};
const readLines = (file) => (isPacked(file) ? readPacked(file) : readText(file)).split("\n").map(parseJson).filter(Boolean);

/** Bundles and item facts, from the built data (bundles.json, rows) or from the source tree. */
export function loadCatalogData(dir = CATALOG_DATA_DIR) {
  const json = (...at) => parseJson(readText(path.join(dir, ...at)));
  const items = new Map();
  let bundles = json("bundles.json")?.bundles;
  let head;
  if (bundles) {
    const rows = readLines(path.join(dir, "rows.jsonl"));
    for (const r of rows) items.set(r.id, { category: r.category, kind: r.kind, delivery: r.cost, description: "" });
    for (const category of new Set(rows.filter((r) => r.cost === "listed").map((r) => r.category))) {
      for (const s of readLines(path.join(dir, "shards", `${category}.jsonl.gz`))) if (items.has(s.id)) items.get(s.id).description = s.meta.description ?? "";
    }
    const built = json("catalog.json");
    head = { catalogVersion: built?.catalogVersion, treeSha: built?.builtFrom };
  } else {
    bundles = entriesOf(path.join(dir, "bundles")).filter((e) => e.name.endsWith(".json")).map((e) => json("bundles", e.name)).filter(Boolean);
    for (const category of entriesOf(path.join(dir, "items"))) {
      for (const item of entriesOf(path.join(dir, "items", category.name))) {
        const m = json("items", category.name, item.name, "meta.json");
        if (m) items.set(m.id, { category: m.category, kind: m.kind, delivery: m.delivery, description: m.description ?? "" });
      }
    }
    const lock = json("catalog.lock.json");
    head = { catalogVersion: lock?.catalog_version, treeSha: lock?.tree_sha };
  }
  return { bundles, items, vocab: json("vocab.json") ?? {}, ...head };
}

/** Detect, apply the user's profile, recommend: one call for the CLI and the MCP tool. */
export function recommendProject(cwd, { env = process.env, dataDir, installed = [] } = {}) {
  const facts = applyProfile(detect(cwd, { env, dataDir }), readProfile(cwd, { env, dataDir }));
  return recommend(facts, loadCatalogData(dataDir), { installed });
}
