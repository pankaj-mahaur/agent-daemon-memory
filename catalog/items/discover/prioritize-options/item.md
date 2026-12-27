---
name: prioritize-options
description: "Use when you have too much to do and want help choosing: put tasks, bugs, features or ideas in order of priority, see where to start and what to leave for later."
argument-hint: "[list or file] [capacity]"
---
# Prioritize tasks, bugs and features

Input: $ARGUMENTS

Order candidate work with a formula anyone can read and dispute, then show where capacity runs out. You recommend; the user decides. Rank only when asked for an order or a next step.

## When to use

- Requests, bugs, debts or ideas need an order.
- A period of work has to be planned against limited capacity.
- A piece of work just ended and the question is "what next?".

## Not for

- Writing down or tidying a list without ranking it.
- Choosing between solutions to one problem. Compare them side by side.
- Learning which scoring frameworks exist. Use <<item:prioritization-methods>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | ranked table, or one next step |
| scope | the candidates given or found |
| roles | none |
| gate | decision |
| isolation | none |

If the user wants one answer and not a table, go to "One next step".

1. **Gather** candidates and note where each came from. Merge duplicates.
2. **Fix capacity and the effort unit** before any score (person-months, working hours, or size labels, each mapped to a number that you agree and write down first).
3. **Score** reach x impact x confidence / effort.
   - Reach: people or events in one stated period, the same for every row.
   - Impact: 3 massive, 2 high, 1 medium, 0.5 low, 0.25 minimal.
   - Confidence: 1.0 high, 0.8 medium, 0.5 low.
   - Effort: a number in your unit.

   A missing or off-scale value is asked about, never defaulted: defaults make rows look alike and the ranking looks real while meaning nothing.
4. **Show the table** in the reply: inputs, score, and which inputs are guesses.
5. **Stress it.** For rows near the top and near the cut, double the effort, one row at a time. Where reach is a guess, halve it; where confidence is, drop one level. A row whose place or side of the cut changes is marked unstable.
6. **Cut line.** Walk down adding effort until capacity is used, keeping about 20% free for unplanned work. A prerequisite moves up with a note, whatever its score. Say how much went to debt and maintenance.
7. **Sanity check.** Does the top match the stated goals? Is a goal left with nothing above the line? Has whoever does the work checked the large estimates? Whose view is missing?
8. **Decide.** The user picks. Offer to record the choice, the reason and a review date where the project keeps such things, and write after a yes. At review, compare real effort with the estimate.

### One next step

1. Take candidates from the current state: what just shipped, the current focus, open findings, known gaps.
2. Judge each on fit with the focus, effort (small, medium, large) and how hard it is to undo.
3. Recommend exactly one, with one or two runners-up in a line each.
4. If the user picks something away from the focus, say why that matters once. If they still want it, write the trade-off into the plan and go on.
5. Turn the pick into 4 to 8 deliverables, each with likely files (looked up, not guessed), effort, owning role and how it is verified, plus what is out of scope and what done means.

If the user names another scheme (impact-confidence-ease, must-should-could, value against effort), use it and name it.

## Stops

- Capacity or effort unit unknown: ask before scoring.
- A row lacks an input nobody can supply: list it as unscored, outside the ranking.
- Before writing to a backlog, plan or tracker.

## Done means

- The table or the single recommendation is on screen with its inputs.
- Unstable rows and guesses are marked, and the cut line is shown.
- The user chose, or the choice is listed as open.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Adjusting inputs after seeing the scores until a favourite wins. Change an input only with a new reason, and say so.
- Everything rated high impact, so the scale separates nothing.
- Fixed bands such as "above 1000 is high": they depend on your units and do not carry between lists.
- Platform and maintenance work sinking because its reach is hard to count. Look at it separately before cutting.
