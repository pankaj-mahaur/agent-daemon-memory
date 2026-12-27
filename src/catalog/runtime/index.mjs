// The shipped catalog data as search reads it: found by version, checked against the hashes in
// catalog.json, never fetched. A packed file is unpacked only after its hash, and only up to the cap.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isPacked, unpack, UNPACKED_MAX } from "./packed.mjs";
import { catalogTokens, everyWord, shortWords } from "./tokens.mjs";

export class CatalogDataError extends Error {
  constructor(message) {
    super(message);
    this.name = "CatalogDataError";
  }
}

const damaged = (dir, name) => new CatalogDataError(`catalog data is damaged: ${path.join(dir, name)}; run catalog doctor`);

function manifestOf(dir) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"));
    return manifest?.schema === 1 && manifest.files ? manifest : null;
  } catch {
    return null;
  }
}

/**
 * The first folder of `dirs` that holds data of `version`. Another version is skipped, not read: its
 * postings and shards must never meet newer code.
 */
export function findCatalogDir(dirs, { version }) {
  const seen = [];
  for (const dir of dirs.filter(Boolean)) {
    const manifest = manifestOf(dir);
    if (manifest?.catalogVersion === version) return dir;
    seen.push(`${dir} (${manifest ? `version ${manifest.catalogVersion}` : "no catalog"})`);
  }
  throw new CatalogDataError(`no catalog data of version ${version}; looked in ${seen.join(", ") || "no folder"}. Reinstall the package or the plugin.`);
}

/**
 * word -> the words that may stand for it, from the two lists of synonyms.json. `pairs` may hold a side
 * of several words; only a one-word side is expanded. `near` holds a word and its near words, read both
 * ways, but never from one near word to the next: "draft" is near "outline" and "write", which are not
 * near each other.
 */
export function synonymMap({ pairs, near } = {}, short) {
  const map = new Map();
  const add = (from, to) => {
    if (from.length !== 1) return;
    map.set(from[0], [...new Set([...(map.get(from[0]) ?? []), ...to])].filter((w) => w !== from[0]));
  };
  const both = (one, other) => {
    const [a, b] = [one, other].map((side) => catalogTokens(side, short));
    add(a, b);
    add(b, a);
  };
  for (const pair of Array.isArray(pairs) ? pairs : []) if (Array.isArray(pair) && pair.length === 2) both(...pair);
  for (const [word, others] of Object.entries(near ?? {})) for (const other of others) both(word, other);
  return map;
}

/**
 * first word -> [{ words, gap, means }]: what a phrase of several words stands for, longest phrase first.
 * "roll * out" may have one other word at the star: `gap` is the place of the word after it, or -1.
 */
export function phraseMap({ phrases } = {}, short) {
  const map = new Map();
  for (const [phrase, others] of Object.entries(phrases ?? {})) {
    const words = everyWord(phrase).map((w) => w.word);
    const gap = phrase.split(" ").indexOf("*");
    const means = [...new Set(others.flatMap((word) => catalogTokens(word, short)))];
    map.set(words[0], [...(map.get(words[0]) ?? []), { words, gap, means }].sort((a, b) => b.words.length - a.words.length));
  }
  return map;
}

/** Loads rows, postings, relations and the query words. A shard is read and checked on first use. */
export function loadIndex(dir, { version } = {}) {
  const manifest = manifestOf(dir);
  if (!manifest) throw damaged(dir, "catalog.json");
  if (version && manifest.catalogVersion !== version) throw new CatalogDataError(`catalog data in ${dir} is version ${manifest.catalogVersion}, not ${version}`);

  // What the packed files read so far leave of the cap on unpacked bytes.
  let left = UNPACKED_MAX;
  const read = (name) => {
    let bytes;
    try {
      bytes = fs.readFileSync(path.join(dir, name));
    } catch {
      throw damaged(dir, name);
    }
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== manifest.files[name]) throw damaged(dir, name);
    if (!isPacked(name)) return bytes.toString("utf8");
    try {
      const out = unpack(bytes, left);
      left -= out.length;
      return out.toString("utf8");
    } catch {
      throw damaged(dir, name);
    }
  };
  const json = (name) => JSON.parse(read(name));
  const lines = (name) => read(name).split("\n").filter(Boolean).map((line) => JSON.parse(line));

  const rows = lines("rows.jsonl");
  const near = json("synonyms.json");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const short = shortWords(json("vocab.json"));
  const shards = new Map();

  return {
    dir,
    version: manifest.catalogVersion,
    /** The hash of the source tree this was built from. */
    builtFrom: manifest.builtFrom,
    /** One more data file, read and checked like the rest. */
    data: json,
    rows,
    byId,
    postings: json("postings.json.gz"),
    relations: json("relations.json").items,
    short,
    synonyms: synonymMap(near, short),
    phrases: phraseMap(near, short),
    /** { id, meta, body, refs } of one item, or null. */
    item(id) {
      const row = byId.get(id);
      if (!row) return null;
      const name = `shards/${row.category}.jsonl.gz`;
      if (!shards.has(name)) shards.set(name, new Map(lines(name).map((record) => [record.id, record])));
      return shards.get(name).get(id) ?? null;
    },
  };
}
