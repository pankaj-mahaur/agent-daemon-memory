// Reads a catalog source tree into memory, once. Text comes out with LF line ends and no BOM, so the
// same content gives the same bytes on every machine. Nothing is judged here beyond "can it be read".
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../../flows/sources.mjs";
import { normalise } from "../runtime/item.mjs";

export { normalise };

/** Every file under `dir`, as sorted "a/b.md" paths with their bytes. A link is never followed. */
function readTree(dir, findings) {
  const files = new Map();
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(at);
      else if (e.isFile()) files.set(at, fs.readFileSync(path.join(dir, at)));
      else findings.push({ rule: "CK-01", id: at, message: "a link or special file in the catalog source" });
    }
  };
  walk("");
  return new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * { files, taxonomy, vocab, synonyms, detectRules, renames, planned, evalExempt, shippedNames, released, items, bundles,
 * licenses, findings }. An item is { id, category, meta, itemMd, front, body, refs, trigger, exempt, extra }:
 * `id` and `category` are the folder names, `extra` lists files that have no place in an item folder, and `exempt`
 * is the reason eval-exempt.json gives for the item, or null.
 */
export function loadCatalog(srcDir) {
  const findings = [];
  const files = readTree(srcDir, findings);
  const text = (rel) => normalise(files.get(rel).toString("utf8"));
  const json = (rel, fallback) => {
    if (!files.has(rel)) return fallback;
    try {
      return JSON.parse(text(rel));
    } catch (e) {
      findings.push({ rule: "CK-20", id: rel, message: `${rel} is not JSON: ${e.message}` });
      return fallback;
    }
  };
  const needed = (rel, fallback) => {
    if (!files.has(rel)) findings.push({ rule: "CK-20", id: rel, message: `${rel} is missing` });
    return json(rel, fallback);
  };

  /** A meta.json or bundle file: a plain object, or a finding and null. */
  const record = (rel, id) => {
    const before = findings.length;
    const value = json(rel, null);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) return value;
    if (findings.length === before) findings.push({ rule: "CK-20", id, message: `${rel} is not a JSON object` });
    return null;
  };

  const items = new Map();
  const bundles = [];
  const licenses = {};
  for (const rel of files.keys()) {
    const item = /^items\/([^/]+)\/([^/]+)\/(.+)$/.exec(rel);
    const bundle = /^bundles\/([^/]+)\.json$/.exec(rel);
    const licence = /^licenses\/([^/]+)\.txt$/.exec(rel);
    if (bundle) bundles.push({ id: bundle[1], bundle: record(rel, bundle[1]) });
    else if (licence) licenses[licence[1]] = text(rel);
    else if (rel.startsWith("items/") && !item) findings.push({ rule: "CK-03", id: rel, message: `${rel} is not items/<category>/<id>/<file>` });
    if (!item) continue;
    const [, category, folder, name] = item;
    const key = `${category}/${folder}`;
    if (!items.has(key)) items.set(key, { id: folder, category, meta: undefined, itemMd: undefined, front: {}, body: "", refs: {}, trigger: null, exempt: null, extra: [] });
    const it = items.get(key);
    const ref = /^references\/([a-z][a-z0-9.-]*)\.md$/.exec(name);
    if (name === "meta.json") it.meta = record(rel, folder);
    else if (name === "item.md") it.itemMd = text(rel);
    else if (ref) it.refs[ref[1]] = text(rel);
    else if (name === "evals/trigger.json") it.trigger = json(rel, null);
    else it.extra.push(name);
  }

  for (const [key, it] of items) {
    for (const file of ["meta.json", "item.md"]) {
      if (!files.has(`items/${key}/${file}`)) findings.push({ rule: "CK-01", id: it.id, message: `items/${key}/${file} is missing` });
    }
    if (it.itemMd === undefined) continue;
    try {
      Object.assign(it, parseFrontmatter(it.itemMd, `items/${key}/item.md`));
    } catch (e) {
      findings.push({ rule: "CK-40", id: it.id, message: e.message });
    }
  }

  const evalExempt = json("eval-exempt.json", { schema: 1, items: [] });
  const reasons = new Map((Array.isArray(evalExempt?.items) ? evalExempt.items : []).map((e) => [e?.id, e?.reason]));
  for (const it of items.values()) it.exempt = reasons.get(it.id) ?? null;

  return {
    files,
    taxonomy: needed("taxonomy.json", { shelves: [], categories: {} }),
    vocab: needed("vocab.json", {}),
    synonyms: needed("synonyms.json", { schema: 1, pairs: [] }),
    detectRules: needed("detect-rules.json", { schema: 1, rules: [] }),
    renames: needed("renames.json", {}),
    planned: json("planned.json", { schema: 1, items: [] }),
    evalExempt,
    shippedNames: json("shipped-names.json", { schema: 1, names: {} }),
    released: json("released.lock.json", null),
    items: [...items.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    bundles,
    licenses,
    findings,
  };
}
