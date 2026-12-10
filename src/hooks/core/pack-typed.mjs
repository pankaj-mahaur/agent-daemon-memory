// The packs' typed-command handlers for the prompt.submit phase (packs-2 plan 3.2; hooks/core/prompt-submit.mjs asks here).
//
// Two sources, in this order:
//   user-only handlers  loaded by name. A handler that signs with the user's key (the plan approve) must not be reachable from any
//                       agent-side module, so a pack's registry cannot carry it: test/packs-seal-callers.test.mjs allows exactly this
//                       hooks/ file to reach it. `match` is cheap and pure (it runs on every prompt); `run` loads the module.
//   the packs' registry `typedHandlers` of every pack ({name, own, match, run}); none yet in this part.
// Fail-open: a registry that cannot load adds no handler.

import { parsePlanCommand } from "../../packs/plan/command.mjs";

const PLAN_TYPED = Object.freeze({
  name: "plan-typed",
  own: true,
  // every typed plan command is claimed (so none is captured or extracted); approve and snooze are answered, the rest are the model's
  match: (prompt, host) => parsePlanCommand(prompt, host) !== null,
  run: (ctx) => import("../../packs/plan/approve-hook.mjs").then((m) => m.typedPlan(ctx)),
});

export const USER_ONLY_HANDLERS = Object.freeze([PLAN_TYPED]);

/** The handlers to try, in order. */
export async function packTypedHandlers() {
  let fromRegistry = [];
  try {
    const { fromPacks } = await import("../../packs/registry.mjs");
    fromRegistry = fromPacks("typedHandlers").map((x) => x.item);
  } catch {
    // a pack that cannot load adds nothing
  }
  return [...USER_ONLY_HANDLERS, ...fromRegistry];
}
