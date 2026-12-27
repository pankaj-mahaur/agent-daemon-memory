// The hard caps: how much the catalog may hold, and how large the shipped data may be.
import { LIMITS } from "./schema.mjs";
import { isPacked, unpack } from "../runtime/packed.mjs";

/** Item counts against the taxonomy. A retired item is not live, but still counts toward a category. */
export function capFindings({ taxonomy, items }) {
  const found = [];
  const over = (rule, id, message) => found.push({ rule, id, message });
  const categories = Object.entries(taxonomy.categories);
  if (categories.length > LIMITS.categories) over("CK-34", "taxonomy.json", `${categories.length} categories (at most ${LIMITS.categories})`);
  for (const [name, c] of categories) {
    const subs = Object.keys(c.subs).length;
    if (subs > LIMITS.subsPerCategory) over("CK-34", name, `${name} has ${subs} subs (at most ${LIMITS.subsPerCategory})`);
  }
  if (items.length > LIMITS.items) over("CK-34", "items", `${items.length} items (at most ${LIMITS.items})`);
  const count = (list, key) => list.reduce((map, i) => map.set(key(i.meta), (map.get(key(i.meta)) ?? 0) + 1), new Map());
  for (const [category, n] of count(items, (m) => m.category)) {
    if (n > LIMITS.itemsPerCategory) over("CK-34", category, `${category} holds ${n} items (at most ${LIMITS.itemsPerCategory})`);
  }
  for (const [sub, n] of count(items.filter((i) => i.meta.status !== "retired"), (m) => `${m.category}/${m.sub}`)) {
    if (n > LIMITS.itemsPerSub) over("CK-34", sub, `${sub} holds ${n} live items (at most ${LIMITS.itemsPerSub})`);
  }
  return found;
}

const COPIED = ["taxonomy.json", "vocab.json", "synonyms.json", "renames.json", "detect-rules.json", "shipped-names.json"];

/** `files` is the shipped set, Map<path, Buffer>, as it lies on disk. */
export function sizeFindings(files) {
  const found = [];
  const fail = (id, message) => found.push({ rule: "CK-93", id, message });
  const cap = (id, bytes, max, what = `${id} is`) => bytes > max && fail(id, `${what} ${bytes} bytes (at most ${max})`);
  const sum = (match) => [...files].reduce((n, [name, b]) => n + (match(name) ? b.length : 0), 0);
  // name -> the size of what it holds.
  const unpacked = new Map([...files].map(([name, b]) => {
    if (!isPacked(name)) return [name, b.length];
    try {
      return [name, unpack(b, LIMITS.unpackedBytes).length];
    } catch {
      fail(name, `${name} does not unpack within ${LIMITS.unpackedBytes} bytes`);
      return [name, 0];
    }
  }));
  for (const [name, max] of Object.entries(LIMITS.files)) cap(name, files.get(name)?.length ?? 0, max);
  const shards = [...files.keys()].filter((n) => n.startsWith("shards/"));
  for (const name of shards) cap(name, unpacked.get(name), LIMITS.shardBytes, `${name} unpacks to`);
  if (shards.length > LIMITS.shards) fail("shards", `${shards.length} shards (at most ${LIMITS.shards})`);
  cap("copied", sum((n) => COPIED.includes(n)), LIMITS.copiedBytes, "the copied data files together are");
  cap("notices", sum((n) => n.startsWith("notices/")), LIMITS.noticesBytes, "notices together are");
  cap("catalog", sum(() => true), LIMITS.totalBytes, "the whole catalog is");
  cap("catalog", [...unpacked.values()].reduce((n, size) => n + size, 0), LIMITS.unpackedBytes, "the whole catalog unpacks to");
  return found;
}
