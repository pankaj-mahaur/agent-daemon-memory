---
name: traps-ci-and-pipelines
description: "Use when a CI run may be lying: it shows success though something is broken, a step errored yet passed, a piped command hid the exit code, or a rerun turned it green."
---
# Pipeline result traps

Read when: a green or red run does not explain itself, or someone asks whether it is safe to merge.

Do not trust the single colour. Open every job, matrix legs included, and read each conclusion. Before blaming the change, compare the same job on the base branch or previous run. State what was not run. Examples name GitHub Actions; other systems have equivalents.

## Results that hide a failure

### 1. Green run, red job

A job allowed to fail (`continue-on-error`) or marked report-only does not turn the run red. Check: read its failing tests on each run and compare with the base branch.

### 2. The rerun that passed

The first failure drops out of the list of failed runs. Check: look for runs with more than one attempt and read attempt 1.

```text
gh run list --limit 50 --json databaseId,attempt --jq '.[] | select(.attempt > 1)'
gh run view <run-id> --attempt 1 --log-failed
```

Failing then passing with no change is a flake: fix the cause.

### 3. Cancelled or skipped read as passed

A job cancelled before any step ran tested nothing: rerun it. That differs from a hang that hit its time limit. In GitHub Actions a skipped job reports success, even as a required check. So a final gate job that is skipped because a dependency failed blocks nothing. Make it run with `if: always()` and fail explicitly when any needed job's result is not `success` (allow `skipped` only where you mean it). `always()` alone only makes it run.

### 4. Cached pass

A restored cache or earlier artifact proves something about its inputs, nothing about installed tools, services or configuration. Check: the cache key covers every input that changes the result; change one and watch it miss. Make sure an old report cannot stand in for a current run.

### 5. Skipped or never discovered

Skips count as fine, a filter matching nothing can report success, and a wrapper script can exit zero after the command inside failed. A run against stand-ins says nothing about the real service. Check: read the skip list and its prerequisites, and compare the number of tests run with what you expect.

A pipe can hide the failure too: by default a shell pipeline returns the exit status of its last command, so piping tests into a log or filter can pass while the tests failed. Check: turn on `pipefail` where the shell has it, or read the first command's status. In GitHub Actions, naming `shell: bash` turns it on; the unnamed default does not.

## Results that mislead about the cause

### 6. Retries and raised budgets

A retry tests a hypothesis (load, order, network). A retry or timeout raised until green hides the fault.

### 7. Fixture drift

Recorded responses and mocks age, and the test passes against a shape the real service no longer sends. Check: compare fixtures with the current contract. For a suspicious green test, break the behaviour on a disposable copy, see it fail, then restore.

### 8. "It passes on my machine"

Incremental caches keep old results, a case-insensitive disk accepts wrongly cased imports, and your machine has extra packages and other versions. Check: a fresh copy, the pipeline's runtime version, only the dependencies it installs. Report how many tests ran.

### 9. The job name hides where it died

It may be checkout, install, build or cleanup, not tests. Read the failing step's log. Search for failure markers, ignoring passing tests whose names contain them.

### 10. A service that is not there

A check needing a database or queue gets skipped, or fails for the wrong reason, unless the job starts that service. Wait for readiness, not a fixed time.

## Before you silence anything

Removing a gate, ignoring a path or filtering noisy output needs proof the check still works: plant an error on a throwaway branch, see it go red, remove it.
