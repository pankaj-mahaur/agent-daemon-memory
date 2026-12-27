---
name: test-harden
description: "Use when tests or a CI gate are green but you do not believe them: would they catch a real bug? Breaks the code in a copy to see what goes red; finds stale mocks and hollow coverage."
argument-hint: "[area or tests]"
---
# Test harden

A test is trusted once you have seen it go red for the right reason. Look through three lenses, break the important suspects in a copy, and close the gaps.

## When to use

- Green tests, but it broke in production anyway.
- A gate guards something hard to undo: a deploy, a migration, a deletion.
- A contract, protocol or tool version changed and mocks or fixtures may be stale.
- Someone asks whether these tests test anything.

## Not for

- Only running the tests.
- One test that passes and fails at random: use flake-hunt.
- Writing tests for a new feature: use test-first-loop.
- Reviewing a diff, or only checking it for weakened tests: use <<shipped:verify-trust>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | standard |
| scope | project |
| stop | check: every suspect is red under its break, fixed, or recorded as unprovable here; caps; stagnation: a round adds no new evidence |
| caps | rounds 5, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | plan, per-action |
| isolation | worktree |

A round is one batch of suspects. The loop ends `converged`, `capped` or `not converged`; also stop after 2 hours or the person's own limit. `{test command}` runs the tests; take it from the project manifest or CI config, or ask once.

1. **Baseline.** Note the commit, uncommitted changes, the command, tool versions, the tests in scope and what they need. Run them once: passed, failed, skipped, exit status.
2. **Trace what really runs.** Follow the CI job, hook or script down to the executed commands, test discovery and path filters included. A required test or report that is missing must fail the gate. A skipped or cancelled job is not a pass: read how the final gate adds up results.
3. **Ask before editing.** Say what will change. Work in a separate worktree or throwaway copy that holds the state under test, uncommitted changes included. Never stash, check out or reset the person's working tree.
4. **Read through the three lenses** in `references/lenses.md`:
   - Vacuous: expected and actual come from the same computation, the guard never runs, or a failure is swallowed.
   - Drift: fakes and fixtures no longer match today's real contract.
   - Coverage theatre: lines run but nothing meaningful is asserted. Also list fixed bugs that have no regression test.
5. **Rank suspects** by what a miss would cost.
6. **Break, one at a time, in the copy.** A separate copy does not isolate credentials, databases or deploy targets. Before breaking a gate, swap the guarded action for a harmless stub, point configuration at a disposable target, and confirm both; if you cannot, record it as unprovable here. Then remove or invert the guarded line, throw inside the function, feed the case the gate must refuse. Read the message: red for another reason proves nothing. Restore, then confirm the diff is back to the baseline. A break that stays green is a confirmed gap. A mutation tool already installed may run on changed lines; download none.
7. **Check recent test edits** for loosened assertions, new skips, deleted tests, raised timeouts and blanket retries.
8. **Close confirmed gaps.** Each new test fails with the guarded line removed and passes with it restored. Keep a new checker only if a bad input trips it and a good twin passes. With every break restored, make a patch or branch of only the new or repaired tests. After a yes, apply it to the project and run the suite there, then remove the copy. Without a yes, keep the patch and say where it is.
9. **Label every finding** as reproduced defect, supported cost, hypothesis or evidence unavailable, with command, output, exit status, expected result and another explanation that could fit.
10. **Report** the gap list, the mutation table (`references/mutation-table.md`), the new tests and what stays unverified.

## Stops

- The gate is not approved: no edits, report the suspects only.
- A break would need a live service, shared data or money: record it as unprovable here.
- A cap or stagnation is reached: hand over the table as it stands.
- A new test exposes a real product bug: report it; do not bend the test to the current output.

## Done means

- Every suspect has a verdict backed by output, and the copy's breaks are all restored.
- New or repaired tests are applied to the project and the suite has run there, or the patch is handed over and its location named.
- Skipped tests are named with what each needs to run.
- Lasting test gaps were offered at wrap-up, not written to memory directly.

## Failure modes

- A wrapper exits zero while the inner test or coverage threshold failed: read the inner status.
- Fixtures taken as proof of how the real service behaves.
- A rerun goes green and the first failure is thrown away: rerun only with a stated theory, and keep the original output.
- "Duplicate" tests pruned along with a distinct case (bad input, cancellation, cleanup failure, permissions).
- Everything fails at once: suspect the harness before the code.
- A failure already on the main branch is still a finding; attribute it with a clean baseline run, not by resemblance.
- Test cleanup deleting more than the test created: record exact ids before creating.
