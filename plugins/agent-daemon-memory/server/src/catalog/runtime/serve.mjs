// Opening the shipped data and deciding what may be shown from it. Shared by the CLI and the MCP tools.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ownVersion } from "../../memory/own-version.mjs";
import { PRODUCT } from "../../product.mjs";
import { findCatalogDir, loadIndex } from "./index.mjs";

/** An item that was never reviewed ("proposed") and one taken back ("retired") are not served. */
export const SERVED = Object.freeze(["accepted", "deprecated", "superseded"]);

/**
 * The data of the plugin folder a variable names, or null. A project can set a variable, and the
 * data's hashes come from the data itself: a full path to this product's plugin, or nothing.
 */
function namedPluginData(root) {
  if (!root || !path.isAbsolute(root)) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "plugin.json"), "utf8"));
    return manifest?.name === PRODUCT.plugin ? path.join(root, "catalog") : null;
  } catch {
    return null;
  }
}

/**
 * Where the data can be, best first: beside the running code (the plugin's when this copy is its
 * server/, the published package's, a built clone's), and only then the plugin folder the host
 * names. A folder of another version is skipped.
 */
export function catalogDirs(env = process.env) {
  const own = path.resolve(fileURLToPath(new URL("../../../", import.meta.url)));
  const plugin = path.dirname(own);
  return [
    path.basename(own) === "server" && fs.existsSync(path.join(plugin, ".claude-plugin", "plugin.json")) ? path.join(plugin, "catalog") : null,
    path.join(own, "catalog"),
    path.join(own, "dist", "catalog"),
    namedPluginData(env.CLAUDE_PLUGIN_ROOT),
  ].filter(Boolean);
}

/** -> the loaded index. Throws CatalogDataError naming every folder it looked in. */
export function openCatalog({ env = process.env, dirs = catalogDirs(env), version = ownVersion() } = {}) {
  return loadIndex(findCatalogDir(dirs, { version }), { version });
}

/** The rows a browse or a list shows: accepted, without experimental and old ones unless asked. */
export function listed(index, include = []) {
  return index.rows.filter((r) => {
    if (r.tier === "experimental" && !include.includes("experimental")) return false;
    if (r.status === "accepted") return true;
    return include.includes("deprecated") && SERVED.includes(r.status);
  });
}

/**
 * What recommend() reads, from the opened (hash-checked) data: accepted bundles, and no member that
 * is in the catalog but not reviewed. A member with no item is a skill the product already ships.
 */
export function servedData(index) {
  const served = (id) => SERVED.includes(index.byId.get(id)?.status);
  const items = new Map(index.rows.filter((r) => served(r.id)).map((r) => [r.id, { category: r.category, kind: r.kind, delivery: r.cost, description: r.cost === "listed" ? (index.item(r.id).meta.description ?? "") : "" }]));
  const bundles = index
    .data("bundles.json")
    .bundles.filter((b) => b.status === "accepted")
    .map((b) => ({ ...b, members: b.members.filter((m) => !index.byId.has(m.id) || served(m.id)) }));
  return { bundles, items, vocab: index.data("vocab.json"), catalogVersion: index.version, treeSha: index.builtFrom };
}

const clip = (s) => String(s).replace(/\s+/g, " ").slice(0, 80);

/** -> { row, record } of a served item, or { refused: why }. */
export function lookup(index, id) {
  const row = index.byId.get(id);
  if (row && SERVED.includes(row.status)) return { row, record: index.item(id) };
  if (row?.status === "retired") {
    const meta = index.item(id)?.meta ?? {};
    return { refused: `${id} is retired (${meta.status_reason ?? "no reason given"}, since ${meta.status_since ?? "an earlier version"})${meta.replaced_by ? `; use ${meta.replaced_by}` : ""}` };
  }
  if (row) return { refused: `${id} is not reviewed yet (${row.status}), so it is not served` };
  const renames = index.data("renames.json");
  const old = Object.hasOwn(renames, id) ? renames[id] : null;
  if (old?.reason === "renamed" && old.to) return { refused: `${id} was renamed to ${old.to} (since ${old.since})` };
  if (old) return { refused: `${id} was ${old.reason} (since ${old.since})${old.to ? `; use ${old.to}` : ", with no replacement"}` };
  return { refused: `no such item: ${clip(id)}` };
}

/** The relations of one item, served ids only. */
export function relatedOf(index, id) {
  const r = Object.hasOwn(index.relations, id) ? index.relations[id] : {};
  const served = (ids = []) => ids.filter((x) => SERVED.includes(index.byId.get(x)?.status));
  // Only a reviewed bundle is named, as in the bundle list.
  const sets = new Set(r.bundles?.length ? index.data("bundles.json").bundles.filter((b) => b.status === "accepted").map((b) => b.id) : []);
  return {
    siblings: served(r.siblings),
    links: Object.fromEntries(Object.entries(r.links ?? {}).map(([k, v]) => [k, served(v)]).filter(([, v]) => v.length)),
    bundles: (r.bundles ?? []).filter((x) => sets.has(x)),
    parent: served(r.parent ? [r.parent] : [])[0] ?? null,
    children: served(r.children),
  };
}
