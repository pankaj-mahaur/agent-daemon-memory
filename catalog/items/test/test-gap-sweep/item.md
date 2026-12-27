---
name: test-gap-sweep
description: "Use when a feature or fix is finished and you wonder what in it was never tested. Reads the change, ranks untested behaviour by risk, writes the top few tests and records the rest."
argument-hint: "[base ref or range]"
---
# Test gap sweep

Behaviour in the current change that could break without any test noticing.

## When to use

- A feature or fix is finished and not yet committed or merged.
- Coverage looks fine, but you doubt the changed code is really checked.

## Not for

- Writing tests first while building.
- Auditing the whole suite for tests that cannot fail: use <<item:test-harden>>.
- Pinning down old code before a refactor: use <<item:test-backfill>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | 3 to 5 new tests; mutation limited to a few minutes |
| scope | all changes since {default branch}, uncommitted and untracked included, plus affected callers |
| roles | none |
| gate | plan, per-action |
| isolation | the working branch; mutations only in a disposable copy |

1. Read the whole change: committed, staged, unstaged and untracked. A branch comparison alone misses the last three. List changed behaviours, not files: each new branch and error path, input rule, permission check, state change, query, outside call and config default. Add callers of changed signatures, and any twin path that must stay in step (flag on and off, real and stand-in).
2. Run {test command} once and record the result. If it already fails, stop.
3. For each behaviour, name the test that would fail if it were wrong. Coverage with branches shows what never ran. A line that ran with no assertion on its effect is still a gap.
4. Check doubtful ones by breaking them. In a disposable copy that holds the state under test, uncommitted and untracked files included (a fresh clone or worktree does not; never stash or reset the user's tree to make one), flip a condition, drop a permission check or change a boundary, and run the tests; if they stay green it is a gap. Do the two or three most harmful by hand, or run an installed mutation tool on changed lines only. Never leave a mutation in the working tree: confirm the diff afterwards.
5. Read the test changes in the diff for weakening: deleted or skipped tests, a focused test that hides the others, looser assertions, snapshots recorded again, lowered thresholds, a mock that replaces the unit under test. List every one.
6. Rank by harm (security, permissions, money, data loss), then likelihood (conditions, boundaries, concurrency), then how silently it would fail, then cost to test. An error path usually beats one more happy path.
7. Show the ranked gaps and the tests you plan to write, with their files, and wait for a yes. Then write the top tests at the lowest level that shows the behaviour: unit for logic, integration for boundaries, end-to-end only for a critical journey. Write the expected value out by hand, not by repeating the code's formula. Wait on conditions, never sleep.
8. See each new test fail against the broken copy and pass against the real code. Run new ones several times to catch flakiness.
9. A test that exposes a real bug: report it, and fix it only if it belongs to this change: show the edit and wait for a yes first. Never edit the expectation to match wrong output.
10. Draft an entry for each remaining gap (behaviour, risk, level), after looking for an existing one. Show the drafts and ask before creating them in {issue tracker} or the project's notes.

## Stops

- The baseline run fails, or tests cannot be run here.
- The diff is empty.
- A gap needs production access or secrets: record it.

## Done means

- Each changed behaviour is marked tested, newly tested or recorded.
- New tests were seen to fail, then pass, and the full suite result is stated.
- Weakened tests are listed.
- What was not checked is said plainly, such as no mutation run. No check is called passed if it did not run.
- Offer lessons about weak spots at wrap-up.

## Failure modes

- Chasing a percentage and testing trivial code while a permission check has none.
- A break is applied in a file the tests do not load, such as built output, so the green result proves nothing.
- A new test mocks so much that no real code runs.
