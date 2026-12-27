---
name: experiment-plan
description: "Use when you want to know if a new version really works better than the old: how to split users, how long to run the test, how many visitors it needs, or whether the result is real or chance."
argument-hint: "[change to test or results to read]"
---
# Experiment plan

One test, one page, one sheet, decided before it starts.

## When to use

- A change deserves a test, or you doubt the traffic is enough.
- A test finished and needs a verdict.

## Not for

- Finding what to change on a page: <<item:cro-audit>>.
- Keeping the idea queue, finding the leaking funnel step or deep data analysis.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one test |
| scope | plan, or readout |
| roles | none |
| gate | plan, per-action |
| isolation | none |

For a finished test, go to step 8.

1. Read product or marketing context. Ask only for gaps: what should improve, the change and why, baseline of this exact page and metric (not a site average), eligible visitors per day, smallest lift worth detecting, testing tool and its statistical method, earlier tests.
2. Write one hypothesis with five named parts: the evidence behind it, the change, the metric it should move, the smallest move that counts and the audience.
3. Pick one primary metric, a few explanatory ones and guardrails that must not worsen (refunds, support tickets, lead quality). Late outcomes get an observation window.
4. Default to two versions with one bold variable. Combinations multiply cells (2x2x2 is 8); a different page at its own address is a split-URL test.
5. Compute the sample and duration.

| File | Read when: |
|---|---|
| references/sizing.md | computing the sample, too little traffic or reading results |

6. Fix the stop rule: results are read at the planned sample and end date. Early stop only for a broken variant or a clearly worse guardrail. Looking at interim results needs a sequential method and more sample. If your tool has its own, follow it.
7. Set the split (50/50, or a ramp to limit risk; same visitor, same variant). Before launch check both variants on phone and desktop and that tracking fires. Save the sheet. During the run change nothing and note outside events.
8. Readout, using the method in references/sizing.md: planned sample reached (else preliminary); split check; difference with its interval; large enough to matter; secondary metrics and guardrails. Verdict: winner (ship), small win (your call), loser (keep control, record why) or inconclusive (bolder change or more traffic; it does not prove no effect). Segments only seed the next test. Record numbers, screenshots, decision and lesson.

## Stops

- Two primary metrics, or no baseline: resolve first.
- "Stop when it looks good" is not a stop rule.
- Launching, changing traffic and shipping the winner are your action.

## Done means

- The sheet has hypothesis, metrics, minimum effect, sample, dates, guardrails and stop rule, all before launch.
- A readout states interval and verdict.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Stopping on an early significant lead, which inflates false positives.
- Several changes in one variant, so nothing can be attributed.
- Picking the winning segment afterwards.
- Reading 95% confidence as a 95% chance the variant is better.
