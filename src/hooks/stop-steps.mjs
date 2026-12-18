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
import { STEP_TABLE, STOP_DEADLINE_MS } from "./step-table.mjs";

/** The Stop steps, in order: the "stop" table of hooks/step-table.mjs. */
export const STEPS = STEP_TABLE.stop;

/**
 * The deadline every Stop step shares, in epoch ms. In the hook process it counts from the process start (`performance.timeOrigin`),
 * so loading the dispatcher is part of it (spike S5); a caller in a long-lived process counts from now, since its timeOrigin is old.
 */
export const stopDeadline = ({ fromProcessStart = false } = {}) => (fromProcessStart ? performance.timeOrigin : Date.now()) + STOP_DEADLINE_MS;

// One tree fingerprint per Stop: a second step that needs the same folder's tree reads the first's (ctx.treeOf).
const memoTreeOf = () => {
  const seen = new Map();
  return async (cwd, opts) => {
    const key = `${cwd}\0${opts?.env?.HOME ?? ""}`;
    if (seen.has(key)) return seen.get(key);
    const fp = await import("../verify/fingerprint.mjs");
    // The dispatcher may have started this folder's fingerprint already (fingerprint.mjs startTreeOf): the same git calls, begun earlier.
    const early = fp.takeStartedTree(cwd, opts?.env ?? process.env);
    const tree = early ? await early : fp.treeOf(cwd, opts);
    // A null (git failed, or out of time under one step's deadline) is not kept: a later step with more time may get a tree.
    if (tree) seen.set(key, tree);
    return tree;
  };
};

/**
 * Run the Stop steps → the hook's JSON answer. Gives the steps ctx.deadline (the shared deadline: a step with `minLeftMs` is skipped when less
 * remains; verify's own 2.5 s is capped by it) and ctx.treeOf (the per-Stop memo). A step flagged `after` runs after the chain even
 * when an earlier step blocked; it cannot block and its message is dropped.
 * @returns {Promise<object>}
 */
export async function runStopSteps(given, steps = STEPS) {
  // A copy: the caller's object is not changed, and each Stop gets its own deadline and memo.
  const ctx = { ...given, deadline: given.deadline ?? stopDeadline(given), treeOf: given.treeOf ?? memoTreeOf() };
  const lines = [];
  let answer = null;
  const left = () => ctx.deadline - Date.now();
  // A step's `prefetch` starts background work (a git call) before the chain, so it overlaps the steps before it. Awaited here only for its
  // start (a settings read and an import); the work itself is the step's to collect, and a prefetch never blocks or fails the Stop.
  const cancels = [];
  for (const step of steps) {
    if (!step.prefetch || (step.minLeftMs && left() < step.minLeftMs)) continue;
    try {
      const cancel = await step.prefetch(ctx);
      if (typeof cancel === "function") cancels.push(cancel);
    } catch {
      // the step does the work itself
    }
  }
  for (const step of steps) {
    if (step.after) continue;
    if (step.minLeftMs && left() < step.minLeftMs) continue;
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
      answer = { ...r, ...(joined ? { systemMessage: joined } : {}) };
      break;
    }
    clearStopBlock(ctx.input?.session_id, step.name);
    if (r.systemMessage) lines.push(r.systemMessage);
  }
  // `after` steps: always, in order, even behind a block; they cannot change the answer.
  for (const step of steps) {
    if (!step.after || (step.minLeftMs && left() < step.minLeftMs)) continue;
    try {
      await step.run(ctx);
    } catch {
      // an after step never blocks and never breaks the answer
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
  return answer ?? (lines.length ? { systemMessage: lines.join("\n") } : {});
}
