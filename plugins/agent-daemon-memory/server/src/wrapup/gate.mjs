// The gate (13 §5.3): decides, in code and without a model, whether a session gets a
// wrap-up pass. Pure: every input is passed in, so every fixture decides the same way.
//
// "Trivial" is deterministic (12 v16.1): no edits and no corrections (and no skill
// failures). Subagent, headless, ad-worker and flow-run sessions are skipped. A pass runs
// at most once per session. The decision is one of:
//   run    a model pass may start now (a Stop block, or the typed command's own pass)
//   offer  say so, run nothing (the user types /wrap-up when they want it)
//   skip   do nothing, silently (the reason is for tests and `status`)

export const COST_LINE = "about 4-8k tokens";

/**
 * @param {object} i
 * @param {"typed"|"stop"|"marker"} i.trigger  typed: the user ran /wrap-up; stop: an end phrase and a Stop; marker: SessionEnd
 * @param {"off"|"offer"|"auto"} i.mode
 * @param {{status?:string|null, flow?:boolean}|null} i.state
 * @param {{edits?:boolean, corrections?:number, skillFailures?:number}} i.facts
 * @param {{headless?:boolean, subagent?:boolean, worker?:boolean, flowRun?:boolean}} [i.session]
 * @param {string[]} [i.workModes]  the session's work modes (hooks/work-mode.mjs state), possibly empty
 * @param {{pending?:number, autoToday?:number, ignored?:boolean}} [i.queue]
 * @returns {{action:"run"|"offer"|"skip", reason:string}}
 */
export function decide({ trigger, mode, state = null, facts = {}, session = {}, workModes = [], queue = {} }) {
  const skip = (reason) => ({ action: "skip", reason });
  const offer = (reason) => ({ action: "offer", reason });
  const typed = trigger === "typed";

  // The user's own command is always allowed (it writes only pending proposals).
  if (typed) {
    if (session.subagent) return skip("subagent");
    if ((queue.pending ?? 0) >= 30) return skip("queue-full");
    return { action: "run", reason: "typed" };
  }
  if (mode === "off") return skip("off");
  if (session.subagent) return skip("subagent");
  if (session.headless) return skip("headless");
  if (session.worker) return skip("worker");
  if (session.flowRun || state?.flow) return skip("flow-run");
  if (state?.status) return skip(`already-${state.status}`);
  if (state?.optout) return skip("opted-out");

  const trivial = !facts.edits && !(facts.corrections > 0) && !(facts.skillFailures > 0);
  if (trivial) return skip("trivial");

  if ((queue.pending ?? 0) >= 30) return skip("queue-full");

  if (trigger === "marker") return mode === "auto" || mode === "offer" ? offer("ended-without-wrapup") : skip("off");

  // trigger "stop": an end phrase was typed and this Stop may block once.
  const modes = new Set(workModes);
  if (modes.has("nonstop") || modes.has("loop")) return skip("unattended-mode");
  if (modes.has("guided") || modes.has("step-through")) return offer("stepping");
  if (modes.has("read-only")) return offer("read-only");
  if (mode === "offer") return offer("mode-offer");
  if ((queue.autoToday ?? 0) >= 5) return skip("daily-cap");
  if (queue.ignored) return offer("ignored-before");
  return { action: "run", reason: "end-signal" };
}
