---
name: option-matrix
description: "Use when a choice is hard to reverse or you are torn: a design, architecture, public API or life path. Lays out several options before judging, weighs them on agreed criteria, records why."
argument-hint: "[the choice to make]"
---
# Option matrix

Frame, generate, agree what better means, compare, record. It stops the first reasonable idea from winning by default.

## When to use

- Undoing the pick would be costly: system shape, a published interface, a data model.
- People disagree, one approach already failed, or someone asks for options.
- A personal choice with several plausible answers.

## Not for

- A choice that is easy to reverse or has a standard answer.
- A question that needs sourced research first; use <<item:deep-sweep>>.
- A go or stop on whether an idea is worth doing at all; use <<item:decide-council>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | one request or statement |
| roles | none |
| gate | decision |
| isolation | none |

1. Frame in at most three sentences: the gap, who it hits, the limits. Add what is out of scope.
2. Write five to eight numbered options, one short paragraph each, with no judging. Include: do nothing, patch the symptom, fix the cause, reframe so the problem vanishes, the opposite of the common assumption, and a method borrowed from another field. To find more, remove a constraint and then work back, or ask what would make it worse and flip each answer.
3. Agree three to five criteria before comparing, such as effort, reversibility, one case or a whole class, upkeep, user effect, time to value. When the options are packages, start from fit, maintenance, community, documentation, licence and dependency weight. Weight them if unequal. Ask the user.
4. Stop generating. Fill one table, options by criteria, one grade per cell on a three-step scale (good, fair, poor). No elaborate scoring.
5. Judge: an option better everywhere wins. When close, take the lower risk and lower upkeep. An expensive winner may get a cheap stopgap now with the real work scheduled. Do nothing is a valid answer; say it openly.
6. Star the winning row and write one sentence with the reason. Add: reversible or not, who decides, and what new fact would flip the pick.
7. Save options, criteria, the difference between first and second, and why each other one lost, where the project keeps decisions.

When run as a step inside other work, keep the whole thing to about ten minutes.

## Stops

- The criteria are not agreed: do not grade.
- A tie the criteria cannot break: say so and ask for a second view.
- Only one approach makes sense: say that and skip the matrix.

## Done means

- A starred pick with reason, decider and flip condition is recorded.
- Every rejected option has a reason.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- An option added during grading, which nobody examined.
- Judging takes longer than generating did. Take the leader and move.
