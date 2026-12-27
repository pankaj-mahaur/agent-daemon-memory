---
name: green-pr
description: "Use when you pushed or have an open pull request and want to know if CI passed and it can merge: wait for the checks, read why a job failed, fix it and push again."
argument-hint: "[branch or PR number]"
---
# Green PR

A push is not finished until the checks for that commit have been read. Stay with them; do not leave a red run for the user to find.

## When to use

- Right after a push to a branch with a pull request.
- The user asks whether a change is green or ready to merge.
- A pull request's checks are red.

## Not for

- A build that fails on your own machine. Triage it there first.
- One test that passes and fails on the same code. Hunt the flake separately.
- Merging or releasing. This ends at a report.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | light |
| scope | branch |
| stop | check: every job for the head commit read and green; caps; stagnation: the same failure twice |
| caps | rounds 3, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | per-action |
| isolation | none |

A round is one fix followed by one push (`rounds`). The loop ends `converged` (every job read and green), `capped` or `not converged`; never call a capped loop converged.

The commands below are for GitHub with the `gh` tool. On another host use its own pipeline view; the order stays the same.

1. Run the project's local gate if it has one. Note the head commit.
2. Push only with the user's permission.
3. Find the runs for that commit, not the latest run on the branch. Pass the full hash (`git rev-parse HEAD`):

```text
gh run list --commit <sha>
gh pr checks <pr> --watch
```

A run can take a moment to register after a push: wait a minute and list again. If there is still none, that is not green. Look for a merge conflict, a branch or path filter that excludes the change, or a workflow that needs approval.

4. When it finishes, list every job with its conclusion. A job allowed to fail (`continue-on-error`) can be red inside a successful run.

```text
gh run view <id> --json attempt,jobs
gh run view <id> --log-failed
gh run view <id> --attempt 1 --log-failed
```

The last line matters when the attempt number is above 1: what a rerun turned green is only in the earlier attempt.

5. Read the failing step, not the job name. A "build and test" job that dies in half a minute probably never reached the build.
6. Sort each failure before touching code:

| Kind | Sign | Action |
|---|---|---|
| your change | fails in code or tests you touched, or passed on the base branch | reproduce with the job's own commands, then fix |
| already broken | the base branch fails the same way | tell the user; do not fold the fix in unasked |
| flaky | same commit passes and fails | report it and hunt the cause; one rerun only, to confirm |
| no runner | job cancelled with no steps run | rerun it (`gh run rerun <id>`); not a code fault |
| settings | missing secret or expired token | no commit fixes it; say what the user must change |

7. Fix the cause. A skipped test, a longer timeout or a job allowed to fail is not a fix.
8. Run the local gate again, push with permission, and return to step 3 for the new commit.
9. Report per job: green, red with cause, skipped or not run, plus anything only an earlier attempt showed.

## Stops

- Three rounds used, or the same failure twice with no new evidence: report what you tried.
- `gh` is not signed in or the repository cannot be read: say the checks were not verified, run the failing job's commands locally and label that as local only.
- The fix needs a secret, a settings change or a weaker check: that is the user's decision.

## Done means

- The runs read belong to the current head commit.
- Every job is accounted for, including allowed-to-fail and skipped ones.
- Lessons about a cause that will recur were offered at wrap-up.

## Failure modes

- Calling it green from the run's overall mark while a non-blocking job is red.
- Reading the previous commit's run because the new one had not started yet.
- Trusting a local pass that reused an incremental cache, or ran on a filesystem that ignores letter case.
