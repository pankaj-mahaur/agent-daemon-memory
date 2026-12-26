// One item as it was built: the hash the version lock holds for it, so what is served can be checked
// against the row search returned. The build uses the same function, so the two cannot drift.
import crypto from "node:crypto";

export const normalise = (text) => String(text).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

/** Keys that change without the item changing for its reader. */
const VOLATILE = ["version", "changes", "checked", "eval", "since"];

// JSON with every object's keys sorted, the spelling the lock has always hashed.
const canonical = (value) => JSON.stringify(JSON.parse(JSON.stringify(value)), (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

export function itemSha({ meta, itemMd, refs = {} }) {
  const kept = Object.fromEntries(Object.entries(meta).filter(([k]) => !VOLATILE.includes(k)));
  const value = { meta: kept, item_md: normalise(itemMd), refs: Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, normalise(v)])) };
  return crypto.createHash("sha256").update(canonical(value)).digest("hex");
}

/**
 * True when `record` holds the text its card stands for. `sha` is the lock's hash, of the source: installs compare
 * versions by it. A text that ships without its links to planned items has a hash of its own, `text_sha`.
 */
export const isRecordOf = (row, record) =>
  !!record && itemSha({ meta: record.meta, itemMd: record.body, refs: record.refs }).slice(0, 12) === (row.text_sha ?? row.sha);

/** The text of an item.md under its front matter. */
export const bodyOf = (itemMd) => normalise(itemMd).replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^\n+/, "");
