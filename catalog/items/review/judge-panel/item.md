---
name: judge-panel
description: "Use when several finished drafts, mockups, summaries or taglines exist and you need a winner picked blind against a rubric written first. Can also score a single piece, and revise it."
argument-hint: "[what to accept or rank]"
---
# Judge panel

Subject: $ARGUMENTS

A scorecard and a pick for work that only judgement can settle, with disagreement left visible.

## When to use

- Several drafts of copy, designs, summaries or prompts exist and one must be chosen.
- One open-ended output must be accepted or sent back.

## Not for

- Implementations that can be run and measured: run a bake-off.
- Finding bugs in code: run a code review panel.
- Checking a single claim, or a question the documentation settles.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | panel |
| size | standard |
| mode | solo (default, one judge) or panel (three judges and a chair) |
| group | 3 or 4 candidates per judging round |
| roles | none |
| gate | review of the scorecard; per-action for paid runs and deletions |
| stop.check | every row scored with evidence, then a verdict against the accept bar |
| caps | 3 revision rounds; perRun 24 |
| cost-line | 1 + 1 + 1 |
| stagnation | a revision round that lifts no low row |
| isolation | none |

Cost: solo is 1 call per group per round; panel is 4 (three judges and a chair) per group per round. A final between group winners costs the same as one group. Work out the total before starting and stay under 24.

1. State the question: accept one, or rank several. Gather what judges read: the original request and any approved earlier stage (requirements before a design).
2. Write the rubric before you read the candidates: a few rows for this kind of output, pass/fail for a hard requirement, 1 to 10 for quality (9-10 ready, 7-8 small tweaks, 5-6 clear gaps, 3-4 major revision, 1-2 rethink), each saying what counts as evidence. Weigh fit to the request above novelty. Fix the accept bar now; if none was given, propose that every pass/fail row passes and each quality row reaches 7, and say so.
3. Blind them: strip author, order and tool hints, give neutral labels, shuffle. A candidate that failed to be produced is listed as failed, never replaced by another generator's work. If runs cost money, state the cost and try one small case first.
4. Judge in fresh contexts that get only the question, rubric and candidates, never the conversation. Use the strongest model tier you have. No judge wrote a candidate or sees another's answer. Each scores every row with a quote or location, and says what would raise a low score.
5. More than four candidates: judge in groups, then group winners meet under the same rubric.
6. Panel mode: the chair writes its own view before reading the judges, then merges scores. Keep the strongest dissent and every split row; dismiss a view only with a reason. All three disagreeing with the chair is a signal to reread. Note if the longest or first candidate keeps winning.
7. Report per candidate and row: evidence, score, anonymous judge id, round; totals; accept, reject or pick. Then reveal which label was which. When the choice is the user's, they make it.
8. Revising, only if asked for more than a score: keep the original, change a copy, fix the lowest rows first and judge again. With one author and one piece, re-check the rows that passed, keep the core message and voice, go back if a passing row drops, and keep each round's scores and text. Label the run converged (bar met) or capped (rounds or call limit), and list the remaining gap.

To trust a new rubric, plant one clearly best candidate and judge over three shuffles: it should win each time with no dissent.

## Stops

- Only one model family: use solo mode in a fresh context and say so.
- No separate contexts: score in the current context against the rubric, row by row with evidence, and label the scorecard "not blind, not independent".
- A paid run has no stated cost yet.
- A cap or stagnation is reached.

## Done means

The user has the scorecard, the verdict and the dissent, and every candidate still exists; any cleanup is listed for a yes. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A rubric written after reading the candidates, so it describes the favourite.
- A score with no evidence behind it.
- Averaging that hides a split.
- Revising until every score is high, which teaches the output to please the judge.
