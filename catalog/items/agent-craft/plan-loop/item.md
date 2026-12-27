---
name: plan-loop
description: "Use when a plan, proposal, design doc or spec needs critique before sign-off: poke holes, find gaps and risks. Fresh reviewers report ranked findings and you fix them, in capped rounds."
argument-hint: "[path to the plan]"
---

# Plan loop: review the plan until no serious finding is left

Plan: $ARGUMENTS

A design error costs a paragraph to fix in a plan and a rewrite once code sits on it.

## When to use

- A plan for several parts or several sessions is written and nothing is built yet.
- A one-session feature whose plan touches data, auth, money or something hard to undo.
- You are about to approve a plan and only its author has read it.

## Not for

- Reviewing code that already exists. Review the diff instead.
- A change under about 30 minutes, in one file, with no unknowns. State the approach in three lines and build it.
- An idea whose choices are not made yet. Settle them first, then write the plan.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| stop.check | a round ends with no verified critical or high |
| caps | iterations 4, perRun 8 |
| stagnation | a finding marked fixed comes back in the next round: stop and tell the user |
| cost-line | 2 reviewers * 4 rounds |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. **Check there is something to review.** The plan states what was asked, what is true today (measured, with where it was read), exact values for each change, an observable done-when per part and a verification section. Fill gaps first, or the round is spent on them.
2. **Pick reviewers.** Several parts: both a technical and a product reviewer, since they find almost separate problems. One session: technical, plus product when a person will see the result.
3. **Start each reviewer with a fresh context.** Give it the plan (file or pasted text), the repository path and its brief. Leave out your reasoning and the conversation, and give no write access.

| File | Read when: |
|---|---|
| references/reviewer-briefs.md | you brief a reviewer |

4. **Collect findings** in a ledger, kept as a section of the plan file:

```text
| id | severity | where in plan | finding | evidence (file:line or link) | change | status |
```

5. **Verify each finding before acting.** Open the cited line or page. Reviewers invent problems too, and a fix for a false one can break a sound design.
6. **Close every row.** Fix it in the plan, or mark it declined with a written reason.
7. **Record the round:** raise the plan's version and add one line to its revision log.
8. **Test the gate.** No verified critical or high in this round: mark the plan final. Otherwise run another round with new reviewers, within these limits.

| Size of work | Rounds |
|---|---|
| One-session feature | 1. If it found a critical or high, fix and run one more, then report whatever that one shows |
| Several parts | until the gate holds, at most 4 |

9. **Report in three lines:** the result, `converged` (the gate held) or `capped` (the limit ended it with something serious open), then rounds run, findings by severity per round, and what was declined and why. The user approves this reviewed version, once, and no product code starts before that.

## Stops

- A critical survives the fourth round: stop there and tell the user. The plan is wrong in its structure, and reviewing more will not repair it.
- A finding turns on taste or on a direction the user already set: put it to them as options, do not change it yourself.
- A finding rests on something nobody has checked: test it with a small throwaway experiment before the plan relies on it.

## Done means

- The last round held no verified critical or high, or the limit was reached and said so.
- Each ledger row is fixed or declined with a reason.
- The plan in the project carries its version and revision log.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Reviewing your own plan in the context that wrote it. It agrees with itself.
- One reviewer on a several-part build.
- Starting another round over a low finding. Fix or log it; it does not reopen the gate.
- Letting the reviewer rewrite the plan, so the findings can no longer be judged one by one.
