// The Stop event's steps, in order. Stop fires after every assistant turn, so a step must be quick
// and quiet: nothing on Stop can block the turn, ask for anything or print a line. What a step
// returns is dropped, so not even a wrong step can stop an agent that works alone.
//
// Add a step by adding a row to the "stop" table (hooks/step-table.mjs) or the packs' (packs/step-rows.mjs).
// A step is `async ({input, cwd, env, host, deadline}) => anything` and never throws (the runner catches anyway).

import { STEP_TABLE, STOP_DEADLINE_MS } from "./step-table.mjs";

/** The Stop steps, in order: the "stop" table of hooks/step-table.mjs. */
export const STEPS = STEP_TABLE.stop;

/**
 * The deadline every Stop step shares, in epoch ms. In the hook process it counts from the process start (`performance.timeOrigin`),
 * so loading the dispatcher is part of it (spike S5); a caller in a long-lived process counts from now, since its timeOrigin is old.
 */
export const stopDeadline = ({ fromProcessStart = false } = {}) => (fromProcessStart ? performance.timeOrigin : Date.now()) + STOP_DEADLINE_MS;

/**
 * Run the Stop steps. Each gets ctx.deadline (the shared deadline); a step with `minLeftMs` is skipped when less remains.
 * A step's `prefetch` starts background work (a git call) before the first step, so it overlaps them; it may return a cancel function.
 * @returns {Promise<void>}
 */
export async function runStopSteps(given, steps = STEPS) {
  // A copy: the caller's object is not changed, and each Stop gets its own deadline.
  const ctx = { ...given, deadline: given.deadline ?? stopDeadline(given) };
  const tooLate = (step) => step.minLeftMs && ctx.deadline - Date.now() < step.minLeftMs;
  const cancels = [];
  for (const step of steps) {
    if (!step.prefetch || tooLate(step)) continue;
    try {
      const cancel = await step.prefetch(ctx);
      if (typeof cancel === "function") cancels.push(cancel);
    } catch {
      // the step does the work itself
    }
  }
  for (const step of steps) {
    if (tooLate(step)) continue;
    try {
      await step.run(ctx);
    } catch {
      // a failed step changes nothing for the turn
    }
  }
  // A prefetch its step never took (skipped for time, or it failed early) is killed: it must not hold the hook process open.
  for (const cancel of cancels) {
    try {
      cancel();
    } catch {
      // gone already
    }
  }
}
