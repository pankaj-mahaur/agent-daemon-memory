// Invented items with their own retrieval words, trigger sets and a small query bank, for the tests
// of the catalog's measuring code. Every item and word here is made up.
import path from "node:path";
import { splitOf } from "../src/catalog/build/eval/bench.mjs";
import { makeItem, writeCatalog, writeFiles } from "./catalog-tree.mjs";

/** An item that search can find by the words of `about` (and by nothing shared with its neighbours). */
export function evalItem(id, about, over = {}, { body } = {}) {
  const item = makeItem(id, {
    title: id.replace(/-/g, " "),
    summary: `Notes. Use when ${about}.`,
    description: `Invented steps for the ${id.split("-")[0]} shed.`,
    use_when: [about],
    keywords: ["invented"],
    status: "proposed",
    since: null,
    ...over,
  }, { body: body ?? `# ${id}\n\nPlain text of ${about}.` });
  // No trigger set unless a test gives it one.
  return { ...item, trigger: null };
}

export const ABOUT = {
  "apple-scale": "crate weights drift on the orchard scale",
  "pear-label": "barrel stickers peel inside the cold cellar",
  "plum-ledger": "harvest invoices disagree with the wagon manifest",
  "fig-ladder": "picker rosters clash across neighbouring terraces",
};

const QUERIES = {
  "apple-scale": ["orchard scale shows drifting crate weights", "crate weights keep moving on that orchard scale"],
  "pear-label": ["stickers peel off every barrel down the cellar", "cold cellar barrel stickers coming loose"],
  "plum-ledger": ["wagon manifest and harvest invoices do not agree", "invoices for the harvest differ from the wagon list"],
  "fig-ladder": ["rosters for pickers clash between terraces", "two terraces booked the same picker roster"],
};

const row = (n, q, gold, over = {}) => {
  const id = `q${String(n).padStart(4, "0")}`;
  return { id, q, gold, acceptable: [], harmful: [], intent: gold.length > 1 ? "multi" : gold.length ? "single" : "none", stack: null, style: "direct", split: splitOf(id), drafter: "agent", batch: "b01", ...over };
};

/** A bank over ABOUT: two rows an item, and four with no answer so that both splits hold some. */
export function evalBank() {
  let n = 0;
  const rows = Object.entries(QUERIES).flatMap(([id, qs]) => qs.map((q) => row(++n, q, [id])));
  for (const q of ["tune a church organ this sunday", "submarine periscope lens replacement", "knit a woollen scarf for winter", "roast chestnuts over an open fire"]) rows.push(row(++n, q, []));
  return rows;
}

export const THRESHOLDS = {
  schema: 1,
  hit_at_1: { floor: 0.7, target: 0.8, gate: 0.7 },
  recall_at_5: { floor: 0.9, target: 0.93, gate: 0.9 },
  harmful_sibling_rate: { floor: 0.15, target: 0.08, gate: 0.15 },
  no_answer_precision: { floor: 0.85, target: 0.9, gate: 0.85 },
};

/** `<root>/catalog` and `<root>/evals/catalog`, as the eval script reads them. Returns `root`. */
export function writeEvalRoot(root, { items, bank = evalBank(), thresholds = THRESHOLDS } = {}) {
  writeCatalog(path.join(root, "catalog"), { items: items ?? Object.entries(ABOUT).map(([id, about]) => evalItem(id, about)) });
  writeFiles(path.join(root, "evals", "catalog"), {
    "queries.jsonl": bank.map((r) => `${JSON.stringify(r)}\n`).join(""),
    "thresholds.json": thresholds,
  });
  return root;
}
