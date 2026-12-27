---
name: funnel-diagnosis
description: "Use when people come but few sign up, pay or stay, and nobody knows at which step they leave: reads your funnel numbers, sizes each leak by what fixing it would add and picks one next test."
argument-hint: "[data file or pasted table] [goal action] [period]"
---
# Funnel diagnosis

From the numbers you have to the one leak worth testing next. Data is read, never changed.

## When to use

- Conversion or retention is low and the cause is a guess.
- A funnel export or pasted table needs a priority.

## Not for

- One page's design, experiment design, tracking setup or copy rewrites.
- Only a share or count from raw events, with no leak to pick: <<item:data-analysis>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one funnel |
| scope | a data export |
| roles | none |
| gate | plan, review, per-action |
| isolation | none |

1. Read positioning notes and any tracking plan. Confirm the goal action, period, segments and data source.
2. Order the stages from first touch to retained user, such as visit, signup started, signup done, first value, paid, active after a set time. Each has one countable event and the same unit (person, session or account).
3. Check the data before reading it: the same cohort followed through, recent entrants given time to convert, no double-fired events, bots and internal traffic out, no stage redefined mid-period. If a later stage is larger than an earlier one, the numbers cannot be read as a funnel yet. Check for mixed units, mixed cohorts and people entering mid-funnel, then for missing or double-fired events and gaps from consent or ad blockers. Fix the cause before ranking.
4. Table per stage: count, rate from previous, rate from start, number lost. Below roughly 100 entering or 10 converting, give direction only.
5. Rank leaks by what recovery adds at the end: people entering x (assumed new stage rate minus current rate) x the downstream rates. That difference is in percentage points, not a relative lift. State the new rate assumed. Compare with your own earlier periods or segments, not industry benchmarks. A big early drop can be normal; a small one near payment may be worth more.
6. Split the chosen stage by source, device, new or returning, plan and country. Check whether a changed traffic mix explains the total.
7. Look at the step itself: promise that brought them against what they see, unclear value or action, too many fields, errors, mobile speed, price or trust doubt, no reason to return. Gather cheap evidence: error logs, recordings, support messages, a run-through yourself.
8. List a few hypotheses with evidence, metric moved, expected size, effort and confidence.
9. Choose exactly one next test with its main metric, a guardrail metric and the current baseline, ready for experiment planning. An obvious defect is just fixed and measured.

## Stops

- Stages cannot be counted on one unit and cohort: report the gap and what to record.
- Counts are too small for any conclusion: say so and suggest talking to users.

## Done means

- A stage table, the chosen leak with its estimated gain, and one test or fix with a baseline.
- Reasons people leave are marked as hypotheses until evidence or a test.
- Offer any lesson about this funnel at wrap-up.

## Failure modes

- Picking the page you like least instead of the one that loses most.
- Slicing small numbers until one segment looks guilty.
- Reading a pattern in recordings as the cause.
- Changing many things at once, so no result can be read.
