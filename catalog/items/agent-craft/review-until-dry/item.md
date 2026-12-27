---
name: review-until-dry
description: "Use when a diff or change must be reviewed and fixed again and again until it is clean, or each fix brings a new problem that the next look catches. Fresh reviewers, proven findings, fixes at the cause, capped rounds."
argument-hint: "[diff or branch] [strict|standard]"
---
# Review until dry

Fresh reviewers look at the change, each finding is proven before it is fixed, and only the fixes are reviewed again. It ends when nothing at or above the bar is open, or at the round cap.

## When to use

- A change should be reviewed and fixed repeatedly before commit.
- New findings keep coming out of earlier fixes.

## Not for

- A written plan: use the plan review loop.
- A single review pass before commit.
- A parity or hardening audit of a large surface.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | one diff |
| roles | none |
| gate | plan; per-action for commit |
| stop.check | no open finding at or above the bar and {test command} passes |
| caps | 3 rounds; perRun 8 |
| cost-line | 2 + 2 + 2 |
| stagnation | 2 rounds without fewer blocking findings, or a repeat |
| isolation | none |

| File | Read when: |
|---|---|
| references/reviewer-brief.md | writing what a reviewer receives |
| references/invariant-sweep.md | a round finds problems only in earlier fixes |

1. Record the starting state and run {test command} once, so new failures can be told from old ones. Pick the bar: strict (nothing at medium or above, the default) or standard (no critical or high). State what done means and the agent calls expected.
2. Start a fresh reviewer with the diff and the done conditions, never your explanation or suspicion. For guard or security code add a second whose only task is to defeat it.
3. Read the diff yourself too.
4. Keep a table: severity, location, how it fails, fix, state.
5. Prove each finding by reproducing it or reading the code path. Drop what you cannot confirm, and say so.
6. Fix the cause, one issue per change, and rerun the checks. Look for the same defect elsewhere read-only and report it; do not widen the diff silently.
7. For a guard or security fix, on a disposable copy, switch the protection off and confirm a test goes red. If all stay green, nothing tests it. Discard the copy.
8. Give the fixes to a fresh reviewer as new, unreviewed code, and prove its findings as strictly. A fix under about 20 lines that touches no guard may be re-read as a diff without counting a round.
9. When the gate holds, report per round: counts by severity, fixed, declined with reason, left. List the low findings; they do not reopen the gate. Then run the final check before commit.

If a final ship-or-fix review follows: blocker means critical or high, should-fix means medium, note means low.

## Stops

- Nothing open at or above the bar, the full suite green, done conditions still true: `converged`.
- 3 rounds used: `capped`. A high finding still arriving in round 3 points at the design: go back to the plan.
- A fixed finding returns: ask; never fix it a third time.
- Blocking count not strictly lower over 2 rounds: escalate once (stronger implementer or an arbiter), then stop.
- Count up by more than 2 over two rounds, or findings more than doubled: stop at once as diverging.
- Two reviewers want fixes that exclude each other: one arbiter picks and records why.

## Done means

- The result says `converged` or `capped`, with what remains. No number of rounds proves the code correct.
- Each fixed finding has a test or check using the exact input that broke, which fails without the fix and passes with it.
- Recurring defect types are offered at wrap-up.

## Failure modes

- Reviewing in the context that wrote the code.
- A test that exercises an easier case than the real defect.
- Passing by loosening tests, widening permissions, swapping dependencies or wiping caches.
- Polishing past the bar because a reviewer asked to find problems always finds one.
