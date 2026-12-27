---
name: growth-review
description: "Use when last week's or month's numbers are in and you want to work out what they mean: compare with targets, read what posts and tests moved, record lessons and pick three next actions."
argument-hint: "[period] [product]"
---
# Weekly or monthly marketing numbers review

Turns the period's numbers into one page and three actions. It reads; it changes nothing on any live system and creates no schedule.

## When to use

- A week or month has ended and the numbers need a decision.
- Experiments or content shipped and the results are not written down.

## Not for

- Designing or reading one test: <<item:experiment-plan>>.
- Putting dates and owners on the next articles: <<item:content-calendar>>.
- Finding why one page does not convert: <<item:cro-audit>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one page |
| scope | one product, one period |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. Set the period (default: the last full week, or month) and the comparison period of equal length. Never compare a partial period with a full one.
2. Find the tracking plan, experiment log, content plan and last review in the project. Ask for any that are missing, and for exports of the numbers. A missing source is named on the page.
3. For at most five metrics write: target, actual, previous, source. Include one that sits near revenue or retention, not only traffic. No target means "no target", not a pass.
4. Before reading a change, check the measurement: tracking edits, outages, bot spikes, date ranges, currency, time zone. A jump on the day of a release is a tracking suspect first.
5. Show counts beside every rate. Under about 100 events in a period, call a change noise unless it repeats.
6. For each experiment: keep, drop, extend or invalid. A test that has not reached its planned sample size or end date is "running", however good it looks. Stopping at the first good day is the costliest mistake here.
7. For content: what was planned, what shipped, and what each shipped piece did. Recent pieces are "too early".
8. Check last review's three actions: done, not done, or dropped, with one line why.
9. Write at most five lessons, each with its evidence and marked "seen once" or "repeated".
10. Choose exactly three actions, each with an owner role, a date, the metric it should move and the result that would make you stop. At least one removes or stops something when an item has missed two periods.
11. Save one new file (default `docs/marketing/reviews/YYYY-MM-DD.md`; keep the project's existing location). Show it for review.

## Stops

- No numbers can be obtained: write what to instrument and end. Do not estimate results.
- Sources disagree by more than about 10% on the same metric: report both and leave the conclusion open.
- Anything that sends, publishes, pauses a campaign or edits a dashboard is listed as an action for the person.

## Done means

- One page, every number with a source and period.
- Every experiment has a status.
- Exactly three actions with date, metric and stop result.
- Lessons were offered at wrap-up.

## Failure modes

- The review becomes a dashboard tour: twenty metrics, no decision.
- A win is declared from a relative lift on a handful of conversions.
- The same unfinished action is carried forward for a third time instead of being dropped or resized.
