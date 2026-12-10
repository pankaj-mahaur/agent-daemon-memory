// Making the "map accepted" record (plugin-packs-2 plan 3.1, 4.3, 5.5). The one place that signs it, with the user's signer.
//
// It needs a review token: an object only memory/review-service.mjs issues, and only in the user's own terminal (no agent shell, a real
// terminal, no agent process above, the dialog code when the terminal is not vouched for). The two callers hold one:
//   - `packs map accept` / `packs map adopt` (src/packs/cli/map.mjs) get it from reviewToken()
//   - wrap-up's apply (the user's own review of a map proposal) passes its token to the pack's afterApply (augment.mjs)
// Nothing agent-side has a token, so nothing agent-side can seal. test/packs-seal-callers.test.mjs holds this module to that: it is the one
// module outside the user-only list that may name the purpose, and it must check the token before it signs.

import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "../../security/user-seal.mjs";
import { isReviewToken } from "../../memory/review-service.mjs";
import { writeTextInside } from "../store.mjs";
import { ACCEPTED_FILE, ACCEPTED_FORMAT } from "./trust.mjs";
import { MAX_DOC_CHARS, docSha } from "./sections.mjs";

/**
 * Seal one version of the map as accepted. Throws without a review token. → { sha, file }
 * @param {{ root: string, project: string, rel: string, text: string, token: object, now?: Date }} o
 */
export function sealAccepted({ root, project, rel, text, token, now = new Date() }) {
  if (!isReviewToken(token)) throw new Error("map accept: this needs a review token (the user's own terminal)");
  if (typeof project !== "string" || !project) throw new Error("map accept: no project key");
  const t = String(text).replace(/\r\n?/g, "\n");
  if (t.length > MAX_DOC_CHARS) throw new Error(`map accept: the doc is over ${MAX_DOC_CHARS} characters`);
  ensureSealKey(root);
  const rec = sealRecord({ format: ACCEPTED_FORMAT, project, rel, docSha: docSha(t), text: t, at: now.toISOString() }, SEAL_PURPOSE.mapAccepted, { root });
  const out = writeTextInside(root, ["memory", "map", project], ACCEPTED_FILE, `${JSON.stringify(rec)}\n`, { maxBytes: 64 * 1024 });
  return { sha: rec.docSha, file: out.file };
}
