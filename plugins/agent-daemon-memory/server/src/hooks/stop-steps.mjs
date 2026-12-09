// The Stop event's steps, in order (13 §2.1, 12 v16.2). Stop fires after every assistant turn
// and has no matcher, so every step starts by deciding whether this turn is its business and
// returns {} fast when it isn't.
//
// One list, one rule: the first step that BLOCKS wins the turn and the later steps don't run.
// Verification's Stop step (src/verify/stop.mjs) goes first in STEPS, so a block it sends beats the
// wrap-up's; the wrap-up then waits for the next Stop (it never blocks inside a block, and
// its once-per-session budget isn't spent). Steps that only talk to the user (systemMessage)
// all run and their lines are joined.
//
// A block is also written to shared state (hooks/stop-state.mjs): a Stop step in another process (verification
// run on its own) marks its block there, and the wrap-up skips its turn while another step's block is pending.
//
// Add a step by adding one row. A step is `async ({input, cwd, env, version, host}) => object|null`
// and never throws (the runner catches anyway).

import { clearStopBlock, markStopBlock } from "./stop-state.mjs";

export const STEPS = Object.freeze([
  { name: "verify-stop", run: (ctx) => import("../verify/stop.mjs").then((m) => m.stopStep(ctx)) },
  { name: "wrapup-stop", run: (ctx) => import("../wrapup/hooks.mjs").then((m) => m.stopStep(ctx)) },
]);

/**
 * Run the Stop steps → the hook's JSON answer.
 * @returns {Promise<object>}
 */
export async function runStopSteps(ctx, steps = STEPS) {
  const lines = [];
  for (const step of steps) {
    let r = null;
    try {
      r = await step.run(ctx);
    } catch {
      r = null;
    }
    if (!r || typeof r !== "object") {
      clearStopBlock(ctx.input?.session_id, step.name);
      continue;
    }
    if (r.decision === "block") {
      markStopBlock(ctx.input?.session_id, step.name);
      // The block wins; the lines of the steps before it still reach the user.
      const joined = [...lines, r.systemMessage].filter(Boolean).join("\n");
      return { ...r, ...(joined ? { systemMessage: joined } : {}) };
    }
    clearStopBlock(ctx.input?.session_id, step.name);
    if (r.systemMessage) lines.push(r.systemMessage);
  }
  return lines.length ? { systemMessage: lines.join("\n") } : {};
}
