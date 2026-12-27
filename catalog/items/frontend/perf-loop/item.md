---
name: perf-loop
description: "Use when a page, dashboard, job or build takes too long: measure it, try one fix at a time, keep only what really makes it faster, and stop on the target, a cap or no gain."
argument-hint: "[what is slow and the target]"
---

# Speed-up loop

A bounded loop: one change per round, judged by the same measurement, stopped by a rule written before the first change.

## When to use

- A page, endpoint, job or build misses a number you can name.
- Several fixes are plausible and you need to know which ones pay.

## Not for

- Only recording numbers before and after a change: use perf-baseline.
- Only finding where the time goes: use <<item:perf-profiling-method>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | standard |
| scope | project |
| stop | check: the target is met under the frozen measurement and `{test command}` passes; caps; stagnation: 2 rounds in a row without a gain beyond the noise |
| caps | rounds 5, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | plan, per-action |
| isolation | worktree |

1. **Set the target.** One metric, one number, one percentile (for example p95 under 300 ms).
2. **Freeze the measurement.** Command, data set, environment, production build, cache state, warm-up discarded. It does not change during the loop. For a percentile, one run is a batch with enough requests (at least 50 for p95).
3. **Measure the noise.** Create a separate worktree, install and build there, and take the baseline and every round in it. Do at least 5 runs on unchanged code: compute the metric per run, take the median of the runs, and treat their spread as the noise. A gain must be larger than it. If the target is already met, say so and stop.
4. **Agree the plan.** Show target, command, noise, files in scope and the time limit (2 hours unless another is agreed now; it does not change during the loop). Get a yes.
5. **Profile**, then pick the single largest cost. State the expected gain before editing.
6. **Change one thing** in that worktree.
7. **Re-measure** with the frozen command, same run count, and run the tests. Gain beyond noise and tests pass: keep it, as its own commit only if the user allows commits, else as a saved patch. Otherwise undo only this round's edit. Before and after come from the same machine and session: after a break, take a fresh baseline on the last kept state.
8. **Log the round:** change, median before and after, spread, kept or reverted.
9. **Check the stop rule**, then go back to step 5 with a fresh profile. The next bottleneck is often not the one the old profile showed.

The run ends `converged` (target met) or `capped` (round cap, 2 rounds without gain, or the time limit). A capped run reports the gap that is left and what would close it, such as a design change.

## Stops

- No target number: ask; "faster" cannot end a loop.
- The noise is as large as the gain you need: fix the measurement first.
- A change would alter behaviour, drop data or add a paid service: ask.
- The only way to measure is load on a live or shared system: needs explicit permission.

## Done means

- Target met, or `capped` with the remaining gap stated.
- A round table with reverted attempts included, and the final number re-measured with all kept changes together.
- Tests pass on the final state.
- Lasting findings are offered at wrap-up.

## Failure modes

- Two changes in one round, so neither can be credited or removed.
- A best run reported instead of the median.
- A faster number because the code now fails early or returns less: compare the output too.
- A cache added to hide a cost, measured only warm.
- Gains that shrink on real data volumes: use a data set of realistic size.
