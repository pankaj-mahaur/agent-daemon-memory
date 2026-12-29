// The packs' typed-command handlers for the prompt.submit phase (packs-2 plan 3.2; hooks/core/prompt-submit.mjs asks here).
//
// Two sources, in this order:
//   the plan command    claimed here, so a typed plan line is never captured or extracted as a correction. The model does the work through the
//                       plan skill and tools; `approve` and `snooze`, which older versions had, get one line that says there is nothing to do.
//   the packs' registry `typedHandlers` of every pack ({name, own, match, run}); none yet in this part.
// Fail-open: a registry that cannot load adds no handler.

import { RETIRED_VERBS, parsePlanCommand } from "../../packs/plan/command.mjs";

const PLAN_TYPED = Object.freeze({
  name: "plan-typed",
  own: true,
  match: (prompt, host) => parsePlanCommand(prompt, host) !== null,
  run: async (ctx) => {
    const verb = parsePlanCommand(String(ctx.input?.prompt ?? ""), ctx.host)?.verb ?? "";
    return Object.hasOwn(RETIRED_VERBS, verb) ? { context: RETIRED_VERBS[verb] } : null;
  },
});

/** The handlers to try, in order. */
export async function packTypedHandlers() {
  let fromRegistry = [];
  try {
    const { fromPacks } = await import("../../packs/registry.mjs");
    fromRegistry = fromPacks("typedHandlers").map((x) => x.item);
  } catch {
    // a pack that cannot load adds nothing
  }
  return [PLAN_TYPED, ...fromRegistry];
}
