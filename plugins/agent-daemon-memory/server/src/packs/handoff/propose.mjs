// `handoff_propose` (packs-2 plan 4.2): the agent fills the NOTES of the handoff (next action, blockers, decisions, dead ends); this builds a
// pending wrap-up `handoff` proposal from them and nothing else. It applies nothing: the user reviews it in their own terminal, and only
// then do the notes go into the latest draft, sealed (review.mjs). The proposal goes through the same checks, caps (3 non-learning per session)
// and expiry as any wrap-up proposal.

import { notesOfProposal } from "./kind.mjs";

/** → one line of text for the agent. Never throws. */
export async function proposeNotes({ cwd, notes, briefId = null, session = null, host = "unknown", env = process.env }) {
  try {
    if (!cwd) return "handoff_propose: this memory server is not bound to a project folder, so there is nothing to attach notes to.";
    const n = notesOfProposal({ notes });
    if (!n.ok) return `handoff_propose: ${n.why}`;
    const { briefTool, submitTool } = await import("../../wrapup/tools.mjs");
    let id = typeof briefId === "string" && briefId ? briefId : null;
    if (!id) {
      const text = await briefTool({ cwd, session: typeof session === "string" && session ? session : null, env });
      id = /^brief_id: (\S+)/m.exec(String(text))?.[1] ?? null;
      if (!id) return `handoff_propose: ${String(text).split("\n")[0].slice(0, 200)}`;
    }
    // The place the notes were written: hashes of the real branch and common git dir, checked when the user accepts (review.mjs), so they cannot end up in another branch's draft.
    let bound = null;
    try {
      const [{ identityOf }, { hashOf }] = await Promise.all([import("./identity.mjs"), import("./record.mjs")]);
      const id = identityOf(cwd, { env, remainingMs: 2000 });
      if (id) {
        // Sealed with the plugin's agent key: the wrap-up validate refuses a bound without it, so a model cannot claim a place for its notes.
        const [{ AGENT_SEAL_PURPOSE, sealAgent }, { adRoot }] = await Promise.all([import("../../security/agent-seal.mjs"), import("../../ad-root.mjs")]);
        bound = sealAgent({ branchHash: hashOf(id.branch), commonDirHash: hashOf(id.commonDir) }, AGENT_SEAL_PURPOSE.handoffBound, { root: adRoot({ env }), bind: "bound" });
      }
    } catch {
      bound = null; // not a repository, or no time: an unbound proposal is accepted as before
    }
    const title = `Handoff notes: ${n.notes.next_action}`.slice(0, 120);
    const line = await submitTool({ cwd, host, env, args: { brief_id: id, proposals: [{ kind: "handoff", title, why: "where this session stopped, for the next one", confidence: 0.8, notes: { ...n.notes, ...(bound ? { bound } : {}) } }] } });
    return `${line} Nothing is applied: the user reviews the proposal in their own terminal, and only then do the notes join the handoff.`;
  } catch (e) {
    return `handoff_propose: could not build the proposal (${String(e?.message ?? e).split("\n")[0].slice(0, 120)})`;
  }
}
