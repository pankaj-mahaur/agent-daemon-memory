// Timing helpers for the few tests that bound how long a piece of code takes ("stays linear", "stays fast on hostile text").
//
// A wall-clock limit in a test that runs in a parallel suite on a shared CI runner has two kinds of noise: one slow stretch (a neighbour test
// starts a process, the runner is throttled) and a machine that is slower all the time. So a limit is taken on the best of several runs (a stretch of
// load that spans every run is rare), and it is scaled by how much slower than the machine this was written on a plain linear pass runs right now,
// measured in the same process before and after the work. A real regression (a quadratic pass, a lost fast path) is far over any such limit.

/** The time of one plain linear pass over a megabyte (about 27 ms on the machine the limits were written on), best of three. */
export const refMs = () =>
  Math.min(...[0, 1, 2].map(() => {
    const t = performance.now();
    const s = "ab c".repeat(262144);
    s.replace(/[b'"]/g, "");
    /(?<![\w-])zzz(?![\w-])/i.test(s);
    return performance.now() - t;
  }));

export const REF_NOMINAL_MS = 30;
/** How much slower than the reference machine a reference pass is right now (never below 1). */
export const scaleOf = (ref) => Math.max(1, ref / REF_NOMINAL_MS);

/** The fastest of `runs` runs of `f`, in ms. */
export const bestMs = (f, runs = 3) => Math.min(...Array.from({ length: runs }, () => {
  const t = performance.now();
  f();
  return performance.now() - t;
}));

/**
 * Time `f` against a base limit: the best of `runs`, with the limit scaled by the load seen in a reference pass taken just before and just after.
 * → { ms, limit, ok, note } (`note` is ready for an assertion message).
 */
export function within(baseMs, f, { runs = 3 } = {}) {
  const before = refMs();
  const ms = bestMs(f, runs);
  const scale = Math.max(scaleOf(before), scaleOf(refMs()));
  const limit = baseMs * scale;
  return { ms, limit, ok: ms < limit, note: `${ms.toFixed(0)} ms (limit ${limit.toFixed(0)} ms: ${baseMs} ms x ${scale.toFixed(1)} for this machine's load)` };
}
