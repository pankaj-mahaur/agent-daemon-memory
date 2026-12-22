// The version lock: a hash per item and bundle, a hash of the tree, and what a change since the last
// release (released.lock.json) must carry.
import crypto from "node:crypto";
import { canonicalSha256 } from "../../memory-install/ledger2.mjs";
import { normalise } from "./load.mjs";

export const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

/** Keys that change without the item changing for its reader. */
const VOLATILE = ["version", "changes", "checked", "eval", "since"];

export function itemSha({ meta, itemMd, refs = {} }) {
  const kept = Object.fromEntries(Object.entries(meta).filter(([k]) => !VOLATILE.includes(k)));
  return canonicalSha256({ meta: kept, item_md: normalise(itemMd), refs: Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, normalise(v)])) });
}

export const treeSha = (items) => sha256(Object.keys(items).sort().map((id) => `${id}:${items[id].sha}\n`).join(""));

/** `items` and `bundles` are loaded and valid; `sizes` maps an item id to its body and reference characters. */
export function buildLock({ items, bundles, sizes, version }) {
  const entries = Object.fromEntries(items.map((i) => [i.id, { version: i.meta.version, sha: itemSha(i), size: sizes.get(i.id) }]));
  const sets = Object.fromEntries([...bundles].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, bundle }) => {
    const { version: v, ...rest } = bundle;
    return [id, { version: v, sha: canonicalSha256(rest), size: JSON.stringify(rest).length }];
  }));
  return { schema: 1, catalog_version: version, tree_sha: treeSha(entries), items: entries, bundles: sets };
}

/** Findings [{ rule, id, message }] for `lock` against the last release. No released lock: none. */
export function checkLock(lock, released, { renames = {}, since = {} } = {}) {
  if (!released) return [];
  const found = [];
  const add = (rule, id, message) => found.push({ rule, id, message });
  for (const space of ["items", "bundles"]) {
    const before = released[space] ?? {};
    for (const [id, now] of Object.entries(lock[space])) {
      const then = Object.hasOwn(before, id) ? before[id] : null;
      if (!then) {
        if (now.version !== 1) add("CK-83", id, `a new item starts at version 1, not ${now.version}`);
        if (space === "items" && since[id] !== lock.catalog_version) add("CK-83", id, `a new item has since ${lock.catalog_version}, not ${since[id]}`);
      } else if (now.sha !== then.sha && now.version <= then.version) add("CK-83", id, `sha changed without a version bump (released version ${then.version})`);
      else if (now.sha === then.sha && now.version !== then.version) add("CK-83", id, `version ${now.version} differs from released ${then.version} but the sha is the same`);
    }
    for (const id of Object.keys(before)) {
      if (!Object.hasOwn(lock[space], id) && !Object.hasOwn(renames, id)) add("CK-89", id, "released id is gone and renames.json does not name it");
    }
  }
  return found;
}
