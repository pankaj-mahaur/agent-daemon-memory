// The evidence the last brief showed, kept so that a proposal which cites a cluster can be checked against it (packs-2 E1L).
//
//   <ad root>/state/packs/evolve-evidence/<projectKey>.json   { format: 1, built, session, clusters: [{ id, size, sessions, files, filesFrom }] }
//
// A cache, not a record of authority: it is not sealed (the sealed purposes are a frozen list, security/agent-seal.mjs), and forging it
// can only make a proposal's provenance read as matching a cluster that was never found. It grants nothing: the user's review decides.
// Synchronous and Node-only: the wrap-up checks call it (they are synchronous), and it sits under state/packs, which purge, forget and
// uninstall already cover. A bad or oversize file reads as absent.

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { readTextInside, writeTextInside } from "../store.mjs";

export const EVIDENCE_REL = ["state", "packs", "evolve-evidence"];
/** Evidence older than the research window (30 days), or from the future, reads as absent. */
export const MAX_AGE_MS = 30 * 86_400_000;
const MAX_BYTES = 16 * 1024;
const ID = /^ev-[0-9a-f]{8}$/;

/** The newest evidence of a project: { built, session, clusters } or null (absent, unreadable, older than the window, from the future). */
export function readEvidence(cwd, { env = process.env, now = Date.now() } = {}) {
  try {
    const key = packProjectKey(cwd, { create: false, env });
    if (!key) return null;
    const r = readTextInside(adRoot({ env }), EVIDENCE_REL, `${key}.json`, { maxBytes: MAX_BYTES });
    if (!r.ok) return null;
    const j = JSON.parse(r.text);
    if (j?.format !== 1 || !Array.isArray(j.clusters)) return null;
    const clusters = j.clusters.filter((c) => ID.test(String(c?.id)) && Number.isInteger(c.size) && Number.isInteger(c.sessions)).slice(0, 8);
    const built = Number(j.built) || 0;
    if (!built || built > now + 3_600_000 || now - built > MAX_AGE_MS) return null;
    return { built, session: typeof j.session === "string" ? j.session : null, clusters };
  } catch {
    return null;
  }
}

/** Keep the evidence of the brief just built. → true when written. Never throws. */
export function writeEvidence(cwd, { session, clusters, now = Date.now(), env = process.env } = {}) {
  try {
    const key = packProjectKey(cwd, { create: false, env });
    if (!key) return false;
    const slim = clusters.slice(0, 8).map((c) => ({ id: c.id, size: c.size, sessions: c.sessions, files: c.files.slice(0, 8), filesFrom: c.filesFrom }));
    writeTextInside(adRoot({ env }), EVIDENCE_REL, `${key}.json`, JSON.stringify({ format: 1, built: now, session: session ? String(session).slice(0, 80) : null, clusters: slim }), { maxBytes: MAX_BYTES });
    return true;
  } catch {
    return false;
  }
}
