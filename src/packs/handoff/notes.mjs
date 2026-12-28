// The agent's notes on a handoff (packs-2 plan 4.2): next action, blockers, decisions, dead ends. They go straight into the latest draft of this
// worktree and branch, so the next session has them at once; `handoff_get` shows them inside the untrusted wrapper, labelled "written by the
// agent, not reviewed". The facts beside them are the plugin's own. Notes with a secret in them are not stored.

import { adRoot } from "../../ad-root.mjs";
import { holdsSecret } from "../../wrapup/scrub.mjs";
import { StoreRefusal, writeRecord } from "../store.mjs";
import { withheldCount } from "../untrusted.mjs";
import { writeDraft } from "./draft.mjs";
import { identityOf } from "./identity.mjs";
import { HANDOFF_STORE, SESSION_RE, cleanNotes, latestAcross, projectKeysFor } from "./record.mjs";

/**
 * Write the notes for the next session, on a fresh draft of the facts as they are now. Earlier notes of this worktree and branch are replaced.
 * → { ok: true, name, withheld } | { ok: false, why }; withheld: lines the next session won't see, because they read like instructions
 */
export async function attachNotes({ cwd, notes: raw, session = null, host = "other", env = process.env, now = Date.now(), root: givenRoot, projectKey: givenKey }) {
  try {
    const notes = cleanNotes(raw);
    if (!notes?.next_action) return { ok: false, why: "a handoff needs a next_action" };
    if (holdsSecret(JSON.stringify(notes))) return { ok: false, why: "the notes hold what looks like a secret" };
    const root = givenRoot ?? adRoot({ env });
    const draft = await writeDraft({ cwd, session, host, source: "brief", env, now, root, projectKey: givenKey, deadline: Date.now() + 5000 });
    if (!draft.ok) return { ok: false, why: draft.why };
    const id = identityOf(cwd, { env, remainingMs: 2000 });
    const latest = id ? latestAcross(root, givenKey ? [givenKey] : await projectKeysFor(cwd, { env }), id.key, { now }) : { ok: false };
    if (!latest.ok) return { ok: false, why: "the handoff could not be read again" };
    const { mac: _mac, ...rec } = latest.rec;
    writeRecord(root, HANDOFF_STORE, latest.projectKey, latest.name, { ...rec, notes, review: null, notesAt: now, notesSession: typeof session === "string" && SESSION_RE.test(session) ? session : null });
    return { ok: true, name: latest.name, withheld: withheldCount("handoff", Object.values(notes)) };
  } catch (e) {
    return { ok: false, why: e instanceof StoreRefusal ? `not stored (${e.reason})` : String(e?.message ?? e).split("\n")[0].slice(0, 120) };
  }
}
