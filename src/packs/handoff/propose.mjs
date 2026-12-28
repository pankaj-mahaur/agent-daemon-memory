// `handoff_propose` (packs-2 plan 4.2): the agent fills the NOTES of the handoff (next action, blockers, decisions, dead ends) and they are stored
// for the next session at once (notes.mjs). The facts beside them are the plugin's own.

import { notesOfProposal } from "./kind.mjs";

/** → one line of text for the agent. Never throws. */
export async function proposeNotes({ cwd, notes, session = null, host = "other", env = process.env }) {
  if (!cwd) return "handoff_propose: this memory server is not bound to a project folder, so there is nothing to attach notes to. Carry on.";
  const n = notesOfProposal({ notes });
  if (!n.ok) return `handoff_propose: ${n.why}`;
  const { attachNotes } = await import("./notes.mjs");
  const r = await attachNotes({ cwd, notes: n.notes, session, host, env });
  const withheld = r.withheld ? ` ${r.withheld} line${r.withheld === 1 ? " reads" : "s read"} like an instruction and will be withheld from it: call again with ${r.withheld === 1 ? "that line" : "those lines"} written as facts.` : "";
  return r.ok
    ? `Handoff notes saved: the next session in this worktree and branch gets them, marked as written by the agent and not reviewed.${withheld} Carry on.`
    : `handoff_propose: nothing was stored: ${r.why}. Carry on, and put the next action in your last message instead.`;
}
