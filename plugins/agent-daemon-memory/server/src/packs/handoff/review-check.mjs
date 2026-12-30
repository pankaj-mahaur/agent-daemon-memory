// Does a handoff's notes carry the user's review seal? (packs-2 plan 3.1, 4.2.) The READ side of the `handoff-reviewed` seal: it can only check,
// never make one (the minting module is review.mjs, user-only). A record's notes count as reviewed only when the seal verifies for this
// install, names this record and covers exactly these notes; anything else reads as "not reviewed", and the notes are shown with that label.

import { SEAL_PURPOSE, verifySealed } from "../../security/user-seal.mjs";
import { notesHash } from "./record.mjs";

/** → true when `rec.notes` is present and its review seal verifies. */
export function reviewVerified(rec, root) {
  try {
    const r = rec?.review;
    if (!rec?.notes || !r || typeof r !== "object") return false;
    if (r.id !== rec.id || r.notesHash !== notesHash(rec.notes)) return false;
    return verifySealed(r, SEAL_PURPOSE.handoffReviewed, { root });
  } catch {
    return false;
  }
}
