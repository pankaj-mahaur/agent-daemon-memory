// The typed `handoff` command's hook side (packs-2 plan 3.6, decision D10): `save` writes the draft now (the Codex path, which has no Stop
// hook, and the way to save before a long break on Claude), `pin` and `unpin` keep the latest record past its expiry. Runs in the prompt hook
// on a prompt a person typed; the answer is one line for the user and a context line for the agent saying what was done.
// `propose` is not here: it is the agent's work (the handoff_propose tool), guided by the typed skill.

import { setPinned, writeDraft } from "./draft.mjs";

const ago = (ms) => (ms < 90_000 ? "just now" : `${Math.round(ms / 60_000)} min ago`);

export async function runTyped(ctx, verb) {
  const input = ctx.input ?? {};
  const cwd = String(input.cwd || ctx.projectDir?.(input, ctx.host) || process.cwd());
  if (verb === "save") {
    const r = await writeDraft({ cwd, session: input.session_id ?? null, host: ctx.host, source: "typed", env: process.env, deadline: Date.now() + 3000, force: true });
    const line = r.ok ? `handoff saved: ${r.rec.facts.branch ?? "detached"}, ${r.rec.facts.fileCount} file${r.rec.facts.fileCount === 1 ? "" : "s"}, recorded ${ago(Date.now() - r.rec.capturedAt)} (facts only; \`handoff_get\` shows it)` : `handoff not saved: ${r.why}`;
    return { systemMessage: line, context: `The user typed the handoff command. The plugin ${r.ok ? "saved" : "could not save"} the handoff draft: ${r.ok ? "a facts-only record of this worktree" : r.why}. Nothing else is needed.` };
  }
  const r = await setPinned({ cwd, pinned: verb === "pin", env: process.env });
  const line = r.ok ? `handoff ${verb === "pin" ? "pinned" : "unpinned"}` : `handoff not ${verb === "pin" ? "pinned" : "unpinned"}: ${r.why}`;
  return { systemMessage: line, context: `The user typed the handoff command: ${line}. Nothing else is needed.` };
}
