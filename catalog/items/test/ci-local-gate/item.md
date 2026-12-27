---
name: ci-local-gate
description: "Use when about to push or open a pull request: run the lint, type check, test and build steps of your CI pipeline on your own machine, so it does not fail remotely. Ends in GO or NO-GO."
---
# Local CI gate

Target: $ARGUMENTS

Run the project's own checks on this machine before a push, and say exactly what ran, what did not and why. The result is GO or NO-GO.

## When to use

- "Run the full gate before I push."
- "Does this pass the way CI runs it?"
- CI runs only lint, or is slow, and a red run would cost you a cycle.

## Not for

- A pushed branch or pull request that is already red: fix that run from its logs.
- A verification engine asked for by name.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | the whole suite, or changed tests and their dependents for a small change |
| scope | the diff against the default branch, detected; test command detected from the project |
| roles | none |
| gate | plan if the run will install or pull anything; per-action before a push |
| isolation | a throwaway container for the clean leg |

1. **Find the gate.** The CI configuration says what is checked; a project script that wraps it comes first. Note jobs that may fail without failing the run, and checks that run only on a schedule.
2. **Note the environment:** runtime and tool versions against the ones CI uses.
3. **Choose the size.** A whitespace or lint-only change does not need the whole suite.
4. **Run cheap to costly**, stop at the first failure, fix it, rerun. Mark every phase run, or skipped with a reason:
   - format and lint
   - type check, after deleting incremental type-check state and suspect build caches
   - schema and migration drift
   - tests, with coverage against the project's own target
   - dependency, secret and security scans
   - build and framework deployment checks, static assets, API schema, where the project has them
   - performance sanity, such as query counts, against the project's own limits
   - configuration and logging review
   - diff review: debug prints, breakpoints, focused-only tests, TODO markers, secrets, missing migrations, large files
5. **Clean container leg**, when your OS differs from CI, a dependency is new, or paths or letter case changed. Commit first: only committed files are tested, and paths marked export-ignore are left out. Use an image already present: `--pull=never` makes a missing one fail, and then you ask before pulling it. Install from the lockfile with `CI=true`, and mount nothing writable.

```text
git archive HEAD | docker run --pull=never -i --rm -e CI=true IMAGE sh -c 'mkdir /w && tar -x -C /w && cd /w && INSTALL && TEST'
```

   Replace `IMAGE`, `INSTALL` and `TEST` with the CI's runtime version and commands. Rerun alone any test file that failed to load. A musl image differs from a glibc runner: a native binary that crashes there is a finding about the image, so say that instead of blaming the code.
6. **Read results per test**, not only the exit status. A test that passes on rerun is a flake with a cause: record it.
7. **Score and report.**

```text
Check | command | result | counts
...
Not run, and why:
Verdict: GO | NO-GO
```

Then push only on the user's yes. A local GO is not a green remote run; say which one you have.

## Stops

- A check needs a service or credential that is missing, or the shell refuses or silently skips it: count it as not run. Do not alter the environment to force it.
- A tool would need installing or an image pulling: ask.
- A failure you cannot fix within the task: NO-GO with the output.

## Done means

- Every phase has a result or a stated reason for skipping.
- Skipped tests are counted, and a change to a pipeline is not called verified on unit tests alone.
- The verdict is GO or NO-GO with the list of what was not run.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- A warm cache passes what a cold checkout fails, or produces garbled generated types.
- A case-insensitive disk accepts a wrong-case import that CI rejects.
- A green run that holds a red non-blocking job.
- Reinstalling dependencies in your working copy and breaking tools linked to it; do the clean install in the container.
