// doctor's row for the catalog's --packs argument. `install --catalog` recorded it, so it is expected state:
// an entry that lost it is drift, which repair puts back. Silent otherwise.

import { packsOf } from "./hosts.mjs";

/** recorded: the entry ad wrote; present: the packs the host's entry has now, null when not read → rows. */
export function catalogChecks(recorded, present) {
  if (!present || !packsOf(recorded).includes("catalog") || present.includes("catalog")) return [];
  return [{ code: "entry.catalog", ok: false, note: "the entry lost --packs catalog, so the catalog tools aren't listed: run repair (or install --no-catalog to leave them off)" }];
}
