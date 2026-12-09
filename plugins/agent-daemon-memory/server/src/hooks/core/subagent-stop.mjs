// subagent.stop's row (packs-2 P0.1a), moved from the dispatcher's case unchanged.

/** A subagent's report comes back as a prompt that looks typed: remember it. */
export async function subagentHashes(ctx) {
  const { input } = ctx;
  const { recordScheduled } = await import("../prompt-source.mjs");
  recordScheduled(input?.last_assistant_message, { session: input?.session_id ?? null, kind: "subagent" });
}
