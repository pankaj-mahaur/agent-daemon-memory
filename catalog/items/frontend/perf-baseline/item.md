---
name: perf-baseline
description: "Use when a refactor or upgrade might affect speed and you want proof either way. Saves timings for pages, APIs, startup or builds, plus memory use, and repeats the same runs afterwards."
argument-hint: "[page, route or build]"
---
# Performance baseline

One run is noise. A comparison counts only when both sides ran the same way, several times.

## When to use

- Numbers are needed before touching something that affects speed.
- A change must be checked for a regression.
- Launch targets or two options must be compared.

## Not for

- Fixing what is already known to be slow.
- Finding the cause of slowness: profile it.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | project |
| roles | none |
| gate | per-action |
| isolation | none |

1. Pick the target and mode: [page](references/page-runner.md), [API](references/api-runner.md), [startup and memory](references/startup-runner.md) or [build](references/build-runner.md). Note any service targets the project already has.
2. Record the conditions: commit, machine, environment, production build, network and CPU throttling, cold or warm cache, data set.
3. Look in `.perf-baselines/` for an existing file and read it. A new one gets a new name; nothing is overwritten silently.
4. Run at least 5 times. State any warm-up you discard. Keep every raw result, then report median, lowest and highest.
5. Save the summary and conditions to `.perf-baselines/` and keep it in version control.
6. After the change, rerun identically on the same machine, labelled so that no earlier result is replaced.
7. Report:

| Metric | Before | After | Delta | Verdict |
|---|---|---|---|---|

Verdict is better, worse or no change shown. A difference inside the run-to-run spread is "no change shown". Set the regression threshold before looking, for example 10 percent worse than the median.

8. Offer to run the same script in the build pipeline. Shared runners are noisier, so widen the threshold there.

## Stops

- Fewer runs than planned or unequal conditions: give numbers, no verdict.
- Load testing anything but a local or disposable target needs explicit permission from whoever runs it; writes and rate limits count.
- A tool must be downloaded: ask first.

## Done means

- A saved baseline with its conditions, or a before and after table from matching runs.
- Every number says lab or field.
- A target that was missed is named. Anything worth keeping was offered at wrap-up.

## Failure modes

- A development build compared with a production one.
- Warm cache after, cold before.
- An average hiding a slow tail.
- Fast error responses counted as speed. Check status counts first.
- Another heavy process running during one side only.
