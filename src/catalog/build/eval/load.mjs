// The index the evals search: built from the source tree and loaded as the runtime loads it, so a
// measurement is of the real search() over every item at once.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadIndex } from "../../runtime/index.mjs";
import { isPacked, unpack } from "../../runtime/packed.mjs";
import { buildCatalog, packageVersion } from "../build.mjs";
import { loadCatalog } from "../load.mjs";
import { sha256 } from "../lock.mjs";

/**
 * -> { index, tree, lock, asAccepted }. Search never shows a proposed item, so here one is read as
 * accepted; `asAccepted` says how many, for the record of the run.
 */
export function loadEvalIndex(catalogDir, { version = packageVersion() } = {}) {
  const built = buildCatalog(catalogDir, { version });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-eval-"));
  try {
    for (const [name, bytes] of built.files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), bytes);
    }
    const index = loadIndex(dir, { version });
    let asAccepted = 0;
    for (const row of index.rows) {
      if (row.status !== "proposed") continue;
      row.status = "accepted";
      asAccepted++;
    }
    return { index, tree: loadCatalog(catalogDir), lock: built.lock, asAccepted };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The code that ranks a query and counts the result. */
const MEASURING = ["../../runtime/index.mjs", "../../runtime/near.mjs", "../../runtime/search.mjs", "../../runtime/tokens.mjs", "../cases.mjs", "../index.mjs", "load.mjs", "bench.mjs", "triggers.mjs"];

/**
 * One hash of what a measurement depends on beyond the items, the bank and the gates: the built search
 * data, the trigger sets, the items exempt from their shares and the code above. A record made over another hash says nothing about this tree.
 */
export function searchSha(catalogDir, { version = packageVersion() } = {}) {
  const { files } = buildCatalog(catalogDir, { version });
  const tree = loadCatalog(catalogDir);
  return sha256(JSON.stringify([
    ["postings.json.gz", "synonyms.json", "vocab.json"].map((name) => (isPacked(name) ? unpack(files.get(name)) : files.get(name)).toString("utf8")),
    tree.items.filter((i) => i.trigger).map((i) => [i.id, i.trigger]),
    tree.evalExempt,
    MEASURING.map((file) => fs.readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n")),
  ]));
}
