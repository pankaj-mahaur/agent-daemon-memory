---
name: web-perf-pass
description: "Use when a website or web app screen is janky, slow to load, laggy, stutters on scroll or hover, or regressed. Profile it, fix the cause, and prove the speed up with before and after numbers."
---
# Web performance pass

Turn "it feels slow" into a number, find the cause, fix it, and prove both the gain and the unchanged look. One pass handles one symptom.

## When to use

- A page stutters while scrolling or moving the pointer, or a canvas effect costs frames.
- A page is slow to show or to respond.
- An earlier speed change seems to have made things worse.

## Not for

- Slowness in a server, API or database, or with no sign it is in the browser.
- Only recording a baseline, with nothing to fix.
- Finding which release or commit made something slower than before: <<item:perf-regression-diagnosis>>.
- Repeating many fix attempts toward a target; run that as a separate measured loop.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one symptom, at least 5 runs per side where cheap |
| scope | the named routes and actions |
| roles | none |
| gate | plan, per-action |
| isolation | worktree |

Take routes, preview command, browser command, budgets, noise band, protected paths and the locked-look flag from the project's UI context card (<<item:ui-context-card>>). Ask once for what is missing.

1. **Name the symptom.** Route, action, viewport and number. Use the card's budget, or propose one and say it is assumed. For motion: pointer-moving frame rate equals idle rate, and no frame above 50 ms in steady scrolling. For load and response: LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less. These three are field targets at the 75th percentile; a lab run only approximates them and cannot give a real INP.
2. **Build both sides.** Production builds only, with source maps. The old state is the last commit or, when an earlier change is the suspect, the commit before that change. Build it from a separate clean checkout, outside the working tree, and serve old and new on two ports.
3. **Take a paired baseline.** Same sitting, machine, browser, viewport and data, in a real browser on the real GPU. The spread between runs of one unchanged build is your noise. Use medians. For smoothness count slow frames and the worst frame; a slow frame is one over 33 ms (two refreshes at 60 Hz), or a threshold you state for another refresh rate, the same on both sides; for load also record bytes by type and request count.
4. **Attribute.** Record a profile and find what ran inside the slow frames. A long frame with no script points to GPU or raster work: hide suspects one at a time with injected CSS. For animation causes read <<item:web-animation-perf-rules>>. Gate: you can name the cause and the evidence.
5. **Save the look.** If the look is locked, screenshot the affected states before editing.
6. **Fix one cause.** One change per measurement. If it does not beat the noise, revert it before trying another.
7. **Prove twice.** Rerun the same measurement under the same conditions. Then compare screenshots side by side and look at them. Check reduced motion, phone width, the no-GPU fallback if there is one, the main interactions, and the project's tests.
8. **Report.**

```text
Symptom and budget:
Machine, browser, build, viewport:
Before -> after (median, runs, noise):
Cause and fix:
Decision: keep or revert
Still slow, and why:
Needs a decision:
Not verified:
```

## Stops

- Any visible change to a locked look or a protected path: show it and wait for approval.
- Deleting assets or code found unused, or re-encoding original images: wait for permission.
- No production build, or no way to run a real browser: say what could not be measured and stop there.
- Deploying is outside this pass. After someone deploys, rerun the checks on the live address if the project allows.

## Done means

- The same measurement, run the same way, improved by more than the noise, or the change was reverted and reported.
- Look, fallbacks and interactions were checked, or listed as not verified.
- A lesson about this project's costs was offered at wrap-up.

## Failure modes

- Comparing with numbers from another day or machine. The difference is often the machine.
- Believing one section: one-time stalls move between sections from run to run. Judge totals, or drive only that section and run all old rounds, then all new.
- Optimising code that runs once or is already within budget.
- Deleting an "unused" file whose path is built from parts, or a texture that a model file names.
