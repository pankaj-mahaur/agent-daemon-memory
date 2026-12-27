// The version lock: a hash per item and bundle, a hash of the tree, and what a change since the last
// release (released.lock.json) must carry.
import crypto from "node:crypto";
import { canonicalSha256 } from "../../memory-install/ledger2.mjs";
import { itemSha } from "../runtime/item.mjs";

export { itemSha };
export const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

export const treeSha = (items) => sha256(Object.keys(items).sort().map((id) => `${id}:${items[id].sha}\n`).join(""));

/**
 * `items` and `bundles` are loaded and valid; `sizes` maps an item id to its body and reference characters.
 * `data` is what else reaches the shipped files or decides what may ship, so that a change of it alone is a changed
 * catalog too.
 */
export function buildLock({ items, bundles, sizes, version, data = {} }) {
  const entries = Object.fromEntries(items.map((i) => [i.id, { version: i.meta.version, sha: itemSha(i), size: sizes.get(i.id) }]));
  const sets = Object.fromEntries([...bundles].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, bundle }) => {
    const { version: v, ...rest } = bundle;
    return [id, { version: v, sha: canonicalSha256(rest), size: JSON.stringify(rest).length }];
  }));
  return { schema: 1, catalog_version: version, tree_sha: treeSha(entries), data_sha: canonicalSha256(data), items: entries, bundles: sets };
}

/** Findings [{ rule, id, message }] for `lock` against the last release. No released lock: none. */
export function checkLock(lock, released, { renames = {}, since = {} } = {}) {
  if (!released) return [];
  // `since` carries no pre-release suffix, so 3.6.0 is the version of every 3.6.0-beta.
  const first = String(lock.catalog_version).split("-")[0];
  const found = [];
  const add = (rule, id, message) => found.push({ rule, id, message });
  for (const space of ["items", "bundles"]) {
    const before = released[space] ?? {};
    for (const [id, now] of Object.entries(lock[space])) {
      const then = Object.hasOwn(before, id) ? before[id] : null;
      if (!then) {
        if (now.version !== 1) add("CK-83", id, `a new item starts at version 1, not ${now.version}`);
        if (space === "items" && since[id] !== first) add("CK-83", id, `a new item has since ${first}, not ${since[id]}`);
      } else if (now.sha !== then.sha && now.version <= then.version) add("CK-83", id, `sha changed without a version bump (released version ${then.version})`);
      else if (now.sha === then.sha && now.version !== then.version) add("CK-83", id, `version ${now.version} differs from released ${then.version} but the sha is the same`);
    }
    for (const id of Object.keys(before)) {
      if (!Object.hasOwn(lock[space], id) && !Object.hasOwn(renames, id)) add("CK-89", id, "released id is gone and renames.json does not name it");
    }
  }
  return found;
}
