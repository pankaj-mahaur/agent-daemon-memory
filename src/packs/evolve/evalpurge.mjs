// Real-prompt cases leave with the opt-in (packs-2 E2, D3). A case from the usage log's snippets (`src: "snippet"`) is used only while
// `evolve.log=snippets`; this removes them from the stored sets once it is not, the way the usage log's scratch files go at the next session
// start. The gate already ignores them at once (evalset.mjs casesOf); this takes them off the disk. Node-only and small: the session-start tail
// calls it, so it imports only the record store.

import { RECORD_STORES, listRecords, readRecord, writeRecord } from "../store.mjs";

const STORE = "skill-evals";

/**
 * Rewrite every stored set of a project without its snippet cases. → the number of sets changed. Never throws (a record that does not read, or
 * will not write, is left alone: it reads as absent or is ignored by the gate anyway).
 */
export function purgeSnippetCases({ root, projectKey }) {
  let changed = 0;
  if (!projectKey || !Object.hasOwn(RECORD_STORES, STORE)) return 0;
  let names = [];
  try {
    names = listRecords(root, STORE, projectKey);
  } catch {
    return 0;
  }
  for (const name of names) {
    try {
      const rec = readRecord(root, STORE, projectKey, name);
      if (!rec || !Array.isArray(rec.cases)) continue;
      const keep = rec.cases.filter((c) => c?.src !== "snippet");
      if (keep.length === rec.cases.length) continue;
      writeRecord(root, STORE, projectKey, name, { skill: rec.skill, seeded: rec.seeded, source: "synthetic", cases: keep });
      changed++;
    } catch {
      // left as it is
    }
  }
  return changed;
}
