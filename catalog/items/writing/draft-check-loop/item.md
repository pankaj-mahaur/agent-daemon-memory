---
name: draft-check-loop
description: "Use when a piece of writing must meet set criteria. Checks and corrects it in at most 3 rounds, so improving it has a finish line, with cost shown first and an early stop on repeat failures."
argument-hint: "[what to write and who reads it]"
---
# Draft, check, fix

Writing job: $ARGUMENTS

A capped loop for text that has to meet stated checks. The checks are written before the first draft, so they cannot bend to fit what got written.

## When to use

- A post, email, page, report or script has requirements you can list and test.
- Earlier "make it better" rounds went on with no clear end.

## Not for

- Code behaviour. Build it against failing tests.
- A written plan about to be built. Have fresh reviewers attack the plan.
- One quick edit or proofread. Ask for it directly.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | light |
| scope | brief |
| stop.check | every written check passes on the current text |
| caps | 3 rounds, perRun 3 |
| stagnation | the same check fails in two rounds running, or a fix breaks a check that passed |
| cost-line | 3 |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Write the contract: reader, purpose, source facts, and 3 to 7 checks. Each check is yes or no, such as a limit of 150 words, the ask placed in the first two sentences, every number traced to the source notes, or a next step a new reader can name. Replace "sounds good" with what you would point at.
2. Show the contract with the cost line: at most 3 rounds, one fresh checking call each, 3 calls in all. Wait for a yes or an edit. After that, if a check has to change, tell the user and show the new wording before you use it.
3. Draft once from the source facts. Mark anything missing as [unknown]; do not fill it in.
4. Check. A round is one full check of the current text; round 1 checks the first draft. Count what can be counted (words, required items, banned phrases). For judgement checks, start a reader with no earlier context and give it the text and the checks only, not your reasons. Each result is pass or fail with the sentence that fails. If no fresh reader is available, check it yourself and say the check was not independent.
5. Verify each fail against the text. Drop one that is wrong, and say you dropped it.
6. Fix only after rounds 1 and 2; the third check ends the run. Fix the failed checks only, at the smallest span that solves each. Leave passing text alone.
7. Run every check again as the next round, since a fix is new text. Report one line per round: round number, passed out of total, what changed.
8. End as `converged` when all pass. End as `capped` after round 3 or on stagnation: give the best version, the failing checks, and whether the brief, the facts or a check is the likely cause. Do not start a fourth round.

Show the final text and the check results. You send or publish it yourself.

## Stops

- The contract is not agreed yet.
- A check needs a fact nobody gave: ask for that fact.
- Two checks cannot both hold (a word limit against required points): show the clash and ask which gives way.
- Before writing over an existing file: find it first and ask.

## Done means

- The result is named `converged` or `capped`, with the rounds used.
- Every check has a pass or fail for the final text.
- No check was removed or loosened to get a pass, and no required content was cut to meet a length.
- Any lesson worth keeping, such as a check you will want again, was handed to wrap-up.

## Failure modes

- A check only you can judge, so the loop ends when patience does. Turn it into something a reader can answer.
- The checker is told what you meant, so it passes what the page does not say.
- Each round rewrites the whole piece and loses sentences that already passed.
- A made-up detail added to satisfy a "be specific" check.
