---
name: experiment-backlog
description: "Use when you have many A/B test or growth ideas and do not know which to try first, or repeat ones already tried. Keeps one scored list, a results log and a review rhythm."
argument-hint: "[add|rank|log|review] [backlog file]"
---
# Experiment backlog

The programme around tests: what runs next, what was learned, and what is never retried by accident.

## When to use

- Too many ideas and no order.
- Past results are forgotten and ideas come back.
- A steady experiment rhythm is wanted.

## Not for

- Designing a single test.
- Finding the leak in a funnel.
- Heavy analysis of one finished result.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | experiment programme |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Find the existing backlog, result notes and project context before creating anything. Ask only for what is missing: the one metric the programme should move, traffic per surface, who ships changes, what was tried. Default file: one backlog, one log and one playbook as text files in the project.
2. Fill the list and record each idea's source: drop-off points, weak segments, customer research, support questions, session recordings (hesitation, repeated angry clicks), competitor patterns, and past losers, which often suggest a new angle.
3. Write each as: because of this observation, this change for this audience will have this effect on this metric. No evidence is allowed, but mark it a guess and score confidence low.
4. Score impact, confidence and ease from 1 to 10, average them, and note the risk if wrong. Then check feasibility: a surface that cannot give a readable split test in about two months gets combined with similar ones, moved earlier in the funnel, decided on qualitative evidence, or parked.
5. Give each row a status: queued, running, won, lost, unclear, parked, retired. Never run two tests on the same audience and surface at once. Hand the top idea to test design; the backlog holds only idea, score and status.
6. Let traffic set the pace: a surface can take a new test only as often as a readable one finishes on it. Keep enough ready ideas to fill the next few free slots, since a much longer scored list goes stale. Tie each review to an event, not to a fixed calendar:

| When | Do |
|---|---|
| a test starts | set the dates for its health check and its read-out |
| the health check falls due | look for broken tracking, an uneven split and guardrail harm; call no winner |
| a test ends | write it up, free the surface, start the next ready idea |
| ready ideas run low | refill, rescore, and look for winning patterns not yet tried elsewhere and stages never tested |

7. Log every finished test, losers too: name, date, hypothesis, people per variant against plan, result with change and uncertainty range, guardrails, segments, likely why, reusable pattern, where else it fits, follow-up. When a win holds up, add its pattern, a link to the evidence and where else it could apply to the playbook.
8. An unclear result is usually too little traffic or too small a change: say which, and do not count it as a loss. After two clear losses retire the idea, linking both; it returns only with new evidence that names what changed.
9. Before adding an idea, search the log and retired rows for the same thing in other words.

## Stops

- The plan gate: scoring scale, metric and file location go to the user before the list is written.
- Deleting or rewriting past results: do not; add a correcting row.
- A test that clearly damages a guardrail: report it and recommend stopping at once.

## Done means

- Every row has a source, a hypothesis, a score and a status.
- Every finished test has a log entry with a likely reason.
- Each win that held up is in the playbook.
- The next test is named and runnable on the traffic there is.
- Offer any durable pattern as a project lesson at wrap-up.

## Failure modes

- Ease inflates the ranking until only trivial changes run; a very high win rate suggests the ideas are too safe.
- A result short of its planned size gets counted as a win. Log it as preliminary.
- Adding single lifts together overstates the combined gain.
- Hunting segments until one looks good.
