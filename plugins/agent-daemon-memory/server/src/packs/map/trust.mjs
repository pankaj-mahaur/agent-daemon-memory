// Has the user accepted this version of the map? (plugin-packs-2 plan 4.3, 5.5.) The reader side, safe for the agent-side code that needs
// the answer (the session-start line, the map_get tool, status and doctor). It only reads and verifies; it cannot make a record.
//
//   <ad root>/memory/map/<projectKey>/accepted.seal   { format, project, rel, docSha, text, at, mac }   sealed with the user's signer (purpose map-accepted)
//
// The record is made by seal.mjs, which needs a review token (the user's own terminal): by `packs map accept`, or by wrap-up's apply of
// the user's own review of a map proposal. A version sealed that way is the version the user saw. The copy of the text kept in the record
// is what `packs map accept` shows a later diff against.
//
// mapTrust(...).state:
//   absent      no map doc in the project
//   never       a doc, and the user has not accepted any version
//   accepted    the doc's sha is the sealed one
//   changed     a doc, accepted before, and it differs now (a hand edit, a pull)
//   unverified  a record is there but does not verify (copied from another install or project, or altered): as if there were none
// Only "accepted" is injected at session start. map_get serves the doc in every state, labelled.

import { SEAL_PURPOSE, verifySealed } from "../../security/user-seal.mjs";
import { readTextInside } from "../store.mjs";

export const ACCEPTED_FILE = "accepted.seal";
export const ACCEPTED_FORMAT = 1;
export const ACCEPTED_MAX_BYTES = 64 * 1024;

/** → { ok: true, record } | { ok: false, reason: "absent" | "unreadable" | "bad-format" | "bad-seal" | the store's reasons } */
export function readAccepted(root, project, rel) {
  if (!project) return { ok: false, reason: "absent" };
  const r = readTextInside(root, ["memory", "map", project], ACCEPTED_FILE, { maxBytes: ACCEPTED_MAX_BYTES });
  if (!r.ok) return r;
  let rec;
  try {
    rec = JSON.parse(r.text);
  } catch {
    return { ok: false, reason: "bad-format" };
  }
  if (!rec || typeof rec !== "object" || Array.isArray(rec) || rec.format !== ACCEPTED_FORMAT || typeof rec.docSha !== "string" || typeof rec.text !== "string") return { ok: false, reason: "bad-format" };
  // Bound to its place: a record sealed for another project or another file does not count here.
  if (rec.project !== project || rec.rel !== rel) return { ok: false, reason: "bad-seal" };
  if (!verifySealed(rec, SEAL_PURPOSE.mapAccepted, { root })) return { ok: false, reason: "bad-seal" };
  return { ok: true, record: rec };
}

/**
 * @param {{ root: string, project: string|null, doc: {ok: boolean, rel?: string, sha?: string}|null }} o   doc: readMapDoc's answer
 * @returns {{ state: string, acceptedAt?: string, acceptedSha?: string, record?: object }}
 */
export function mapTrust({ root, project, doc }) {
  if (!doc || !doc.ok) return { state: "absent" };
  const a = readAccepted(root, project, doc.rel);
  if (!a.ok) return { state: a.reason === "absent" ? "never" : "unverified" };
  const rec = a.record;
  const base = { acceptedAt: typeof rec.at === "string" ? rec.at : undefined, acceptedSha: rec.docSha, record: rec };
  return { state: rec.docSha === doc.sha ? "accepted" : "changed", ...base };
}

/** How the user is told what to do for each state (the plugin's own words, never the repo's). */
export const TRUST_NOTE = Object.freeze({
  accepted: "accepted by you",
  never: "you have not accepted this map yet: it is repo text, shown to the agent only when asked. To trust it, run `packs map accept` in your own terminal (it shows you the text first)",
  changed: "changed since you accepted it (a pull or an edit): it is no longer shown at session start. Review the change and run `packs map accept` in your own terminal",
  unverified: "its acceptance record does not verify (made on another install, or altered): treated as not accepted. Run `packs map accept` in your own terminal",
});
