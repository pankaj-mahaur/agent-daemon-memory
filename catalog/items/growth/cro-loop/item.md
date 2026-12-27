---
name: cro-loop
description: "Use when a page or flow converts poorly (visitors drop off; few signups, sales, leads or completed forms) and you want to raise the conversion rate with repeated A/B tests. Runs rounds of hypothesis, experiment and result reading, with a log and a stop rule."
argument-hint: "[page or flow] [primary conversion]"
---
# Conversion loop

Improve one page or flow round by round. The experiment log is the loop's memory.

## When to use

- A landing, pricing, signup, onboarding, form or upgrade screen will be improved over weeks.
- Someone asks for a test loop or an ongoing conversion programme on a page.

## Not for

- Designing or reading a single test: experiment-plan.
- A one-off audit of a page: cro-audit.
- Finding which step leaks across the whole product. Do that first, then bring the step here.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | one page or flow, one primary conversion |
| roles | none |
| gate | plan each round; per-action for launch and ship |
| stop.check | the log: goal met, limit reached or null window filled |
| caps | 5 rounds or an end date; perRun 0 |
| cost-line | 0 |
| stagnation | 2 rounds in a row with no detectable difference |
| isolation | none |

1. Find an existing experiment log and continue it. If there is none, start one with references/log.md. Read what was already tried.

| File | Read when: |
|---|---|
| references/log.md | opening the log or adding a row |

2. Write the baseline: exact conversion definition, current rate, weekly visitors by source and device, main drop point, what may not change (price, legal text, required data), round limit and null window (default 2).
3. Look through the page in this order: is the point clear, does it match what brought the visitor, is there one main action, does proof sit near the claim, which doubts go unanswered, where is the friction. Use recordings, support questions and the drop point as evidence. Fix plain defects (broken button, lost form input) directly; do not test them.
   List the ideas and rank them by expected effect, strength of evidence and effort. Pick one and write it as a hypothesis: the observation, the change, the measure it should move, by roughly how much and for whom. The rest stay in the log as the backlog.
4. Write the plan before any data: primary measure, one or two guardrails that must not get worse (revenue, refunds, retention, errors), audience, smallest lift worth detecting, sample per variant, run length, and what counts as win, loss and no difference.
5. Check the traffic can answer. For two variants at 95 percent confidence and 80 percent power, a rough size per variant is 16 x p x (1 - p) / d^2, where p is the baseline rate and d the absolute difference. A 3 percent baseline and a 10 percent relative lift (d = 0.003) needs about 52,000 visitors per variant. Confirm with a proper calculator. If that takes more than a few weeks, test a bolder change, or ship it and watch, labelled unproven.
6. Check tracking in both variants on desktop and mobile: each event fires once with the right values, a returning visitor keeps the same variant, no personal data reaches analytics, consent is respected. Data from broken tracking is thrown away.
7. The user launches on {deploy target}. Run whole weeks, even if the sample fills early. Change no variant mid-run and run no overlapping test on the same audience and step.
8. Read in this order: planned sample reached; split matches the intended ratio (a clear mismatch means the test is broken, so discard it); difference with its interval; guardrails; whether the size matters in practice. Segments found afterwards are ideas for a later round, not results.
9. Apply the rule from step 4. The user ships the winner or keeps the current page, and test code is removed.
10. Add the log row, including losses, nulls and aborted runs. Then continue, or stop.

No variant uses fake urgency, hidden close controls, guilt wording, pre-ticked consent or a buried cancel.

## Stops

- Two rounds in a row with no detectable difference: end the loop and go back to diagnosis instead of testing smaller tweaks.
- The round limit or end date is reached, or the goal is met.
- Traffic cannot support any test worth running.
- Stop a live run early only for a broken build or a guardrail clearly getting worse.

## Done means

- Every round has a log row with its decision and what was learned.
- The stop reason is written, with the current rate against the baseline.
- Backlog ideas are saved in the log or in {issue tracker}.
- The result is labelled: converged (goal met), capped (round or date limit) or stalled (null window or no usable traffic). A capped loop did not reach its goal; say so.
- Offer lessons that hold beyond this page at wrap-up.

## Failure modes

- Stopping the first time the result looks significant. Early peeks produce winners that vanish after shipping.
- Writing the decision rule after seeing the numbers.
- Changing several things at once and crediting one.
- Clicks rise while revenue or retention falls, and only clicks were watched.
- Quoting an outside benchmark rate as the target.
