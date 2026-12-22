// Catalog fixture trees on disk: one valid item, small trees for the schema, lock and build tests, and
// a synthetic 800-item tree for the caps and timing. Every name and word here is invented.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { removeTempDirs } from "./temp-cleanup.mjs";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CATALOG_DIR = path.join(REPO_ROOT, "catalog");
const readShipped = (name) => JSON.parse(fs.readFileSync(path.join(CATALOG_DIR, name), "utf8"));

/** A temp folder removed after the test. */
export function tempDir(t, prefix = "catalog-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => removeTempDirs([dir]));
  return dir;
}

export const SKILL_SECTIONS = ["When to use", "Not for", "Steps", "Stops", "Done means", "Failure modes"];

/** A valid meta.json for one item. `over` replaces top-level keys; `undefined` removes one. */
export function makeMeta(id = "orchard-check", over = {}) {
  const meta = {
    schema: 1,
    id,
    kind: "skill",
    title: "Orchard check",
    summary: "Fixed order of checks for one invented report. Use when a basket count looks wrong.",
    description: `Use when a basket count looks wrong in ${id}. Checks the crate, the label and the scale in that order.`,
    use_when: ["a basket count looks wrong"],
    not_for: [{ text: "a count that is only slow to arrive", use: null }],
    category: "debug",
    sub: "triage",
    tier: "curated",
    status: "accepted",
    version: 1,
    since: "3.5.1",
    checked: "2026-12-20",
    tags: { phase: ["verify"], stack: ["any"], field: ["software"], scope: "generic", form: ["checklist"] },
    keywords: ["basket", "count"],
    delivery: "typed",
    provenance: { origin: "own", written: "fresh", license: "MIT", lineage: ["0a1b2c3d"], reviewed_on: "2026-12-20" },
    changes: [{ v: 1, date: "2026-12-20", note: "[content] First release." }],
    eval: { trigger: "evals/trigger.json", cases: 8, tier_reached: 1 },
  };
  const out = { ...meta, ...over };
  for (const [k, v] of Object.entries(out)) if (v === undefined) delete out[k];
  if (out.kind !== "skill" && !("delivery" in over)) out.delivery = ["workflow", "preset", "agent"].includes(out.kind) ? "typed" : "reference";
  return out;
}

/** item.md for a meta: spec-only front matter plus the body sections (or `body`). */
export function makeItemMd(meta, { body, front = {} } = {}) {
  const head = { name: meta.id, ...(meta.description ? { description: meta.description } : {}), ...front };
  const text = body ?? [`# ${meta.title}`, "", ...SKILL_SECTIONS.flatMap((s) => [`## ${s}`, "", `Notes on ${s.toLowerCase()} for ${meta.id}.`, ""])].join("\n");
  return `---\n${Object.entries(head).map(([k, v]) => `${k}: ${k === "name" || k === "model" ? v : JSON.stringify(v)}`).join("\n")}\n---\n${text.replace(/\n*$/, "")}\n`;
}

/** { meta, md, refs, trigger } for writeCatalog. */
export function makeItem(id, over = {}, md = {}) {
  const meta = makeMeta(id, over);
  return { meta, md: makeItemMd(meta, md), refs: {}, trigger: { queries: [] } };
}

export function writeFiles(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof text === "string" || Buffer.isBuffer(text) ? text : `${JSON.stringify(text, null, 2)}\n`);
  }
}

/** The relative files of one item folder. */
export function itemFiles({ meta, md, refs = {}, trigger }, { category = meta.category, folder = meta.id } = {}) {
  const base = `items/${category}/${folder}`;
  const out = { [`${base}/meta.json`]: meta, [`${base}/item.md`]: md };
  for (const [name, text] of Object.entries(refs)) out[`${base}/references/${name}.md`] = text;
  if (trigger) out[`${base}/evals/trigger.json`] = trigger;
  return out;
}

/** A catalog source tree with the repo's own taxonomy and vocabulary. Returns `dir`. */
export function writeCatalog(dir, { items = [], bundles = [], renames = {}, released, licenses = {}, files = {} } = {}) {
  writeFiles(dir, {
    "taxonomy.json": readShipped("taxonomy.json"),
    "vocab.json": readShipped("vocab.json"),
    "synonyms.json": { schema: 1, pairs: [] },
    "detect-rules.json": { schema: 1, rules: [] },
    "renames.json": renames,
    "shipped-names.json": { schema: 1, names: { "verify-change": ["plugin-skill"], plan: ["host-reserved"] } },
    ...(released ? { "released.lock.json": released } : {}),
    ...Object.fromEntries(Object.entries(licenses).map(([spdx, text]) => [`licenses/${spdx}.txt`, text])),
  });
  for (const item of items) writeFiles(dir, itemFiles(item));
  for (const b of bundles) writeFiles(dir, { [`bundles/${b.id}.json`]: b });
  writeFiles(dir, files);
  return dir;
}

export function makeBundle(id, members, over = {}) {
  return {
    schema: 1,
    id,
    title: "Orchard set",
    summary: "An invented set for tests.",
    form: [],
    fit: { stack: ["any"], field: ["software"] },
    members: members.map((m) => (typeof m === "string" ? { id: m, why: "part of the set" } : m)),
    budget: { listed_chars: 0 },
    tier: "curated",
    status: "accepted",
    version: 1,
    ...over,
  };
}

// A small seeded generator: the same seed gives the same tree on every machine.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYLLABLES = ["ba", "ko", "mi", "ru", "ta", "len", "vo", "pi", "sun", "dor", "fa", "nel", "qui", "zo", "hal", "mun"];

/**
 * `count` invented items spread over the real taxonomy within its caps (14 per sub, 60 per category).
 * `words` is the size of the invented vocabulary and `bodyWords` the length of a body: together they
 * set how large the search index gets.
 */
export function syntheticItems(count = 800, { seed = 7, words = 1500, bodyWords = 260 } = {}) {
  const taxonomy = readShipped("taxonomy.json");
  const slots = [];
  const perCategory = {};
  // Round robin over the subs, so categories fill evenly.
  for (let round = 0; round < 14 && slots.length < count; round++) {
    for (const [category, c] of Object.entries(taxonomy.categories)) {
      for (const sub of Object.keys(c.subs)) {
        if (slots.length >= count || (perCategory[category] ?? 0) >= 60) continue;
        perCategory[category] = (perCategory[category] ?? 0) + 1;
        slots.push({ category, sub });
      }
    }
  }
  if (slots.length < count) throw new Error(`the taxonomy holds ${slots.length} items at its caps, not ${count}`);
  const random = rng(seed);
  const pick = () => Array.from({ length: 2 + Math.floor(random() * 2) }, () => SYLLABLES[Math.floor(random() * SYLLABLES.length)]).join("");
  const lexicon = [...new Set(Array.from({ length: words * 2 }, pick))].slice(0, words);
  const word = () => lexicon[Math.floor(random() * random() * lexicon.length)];
  const sentence = (n) => Array.from({ length: n }, word).join(" ");
  return slots.map(({ category, sub }, i) => {
    const id = `item-${String(i).padStart(4, "0")}`;
    const meta = makeMeta(id, {
      category,
      sub,
      title: `Item ${i} ${sentence(3)}`,
      summary: `${sentence(8)}. Use when ${sentence(8)}.`,
      description: `Use when ${sentence(9)} in ${id}. Handles ${sentence(9)}.`,
      use_when: [sentence(10), sentence(10)],
      keywords: [word(), word(), word()],
    });
    const each = Math.ceil(bodyWords / SKILL_SECTIONS.length);
    const body = [`# ${meta.title}`, "", ...SKILL_SECTIONS.flatMap((s) => [`## ${s}`, "", `${sentence(each)}.`, ""])].join("\n");
    // Neighbours in the same category, so the relations file has a real size.
    const near = slots.map((s, j) => (s.category === category && j !== i ? `item-${String(j).padStart(4, "0")}` : null)).filter(Boolean);
    meta.siblings = near.slice(0, 1).map((to) => ({ id: to, note: "use when the other case fits" }));
    meta.links = { pairs_with: near.slice(1, 3) };
    return { meta, md: makeItemMd(meta, { body }), refs: {}, trigger: { queries: [] } };
  });
}

/** Bundles of eight over the first `items`: about the planned number of sets. */
export const syntheticBundles = (items, count = 30) =>
  Array.from({ length: count }, (_, i) => makeBundle(`set-${String(i).padStart(2, "0")}`, items.slice(i * 8, i * 8 + 8).map((x) => x.meta.id)));
