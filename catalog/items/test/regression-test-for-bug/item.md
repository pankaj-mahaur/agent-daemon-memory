---
name: regression-test-for-bug
description: "Use when a bug has been patched in code and needs a test so it stays fixed, or an old error is back. Proves the test goes red without the patch and probes sibling paths, not a bug write-up."
argument-hint: "[bug or ticket] [test command]"
---
# Regression test for a bug

Pin the bug with a test that has been seen failing, then look for its twins. Reviewing your own fix is weak: the blind spot that wrote the bug reads it as correct.

## When to use

- A reported bug, or one just fixed, must not come back.
- A fix touched logic with several paths: mock and real mode, a flag, a language, a role.

## Not for

- Finding out why something fails. Debug first.
- Tests for a new feature, or auditing whether an existing suite can fail at all.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | task |
| roles | none |
| gate | plan, per-action |
| isolation | none |

Test command: {test command}. Take it from the project's own scripts. Make at most 3 attempts to get a red test.

1. State the bug in one line: input, expected, actual, ticket if any. If you cannot, go and debug.
2. Before writing anything, show the plan: the bug line, the test file and what it asserts, the expected code change, and any worktree or install. Wait for a yes. Ask again before each later action outside that plan, and before a commit.
3. Write one test for it, named after the bug and the ticket. Assert behaviour or response shape through a public surface, not internal calls. If the code has no tests, first capture what the surrounding behaviour does now.
4. Run it on the old code and keep the failing output. If the fix is already in, make a separate worktree at the last commit without it (the current commit if the fix is uncommitted). Install dependencies there, copy in only the new test file, run it, then remove the worktree. Do not discard or revert work in place. Read the failure: it must be the bug, not a setup or import error.
5. Fix if needed. Run again and keep the passing output.
6. List where the same mistake can occur, then check each place that matters and record the result. Work outwards from the cause, not the symptom:
   - Same assumption: search for the code shape, name or query that was wrong.
   - Same data, another way in: send the failing input through each other entry point and caller.
   - Same feature, another setup: run the check under each mode, flag, language or role that selects different code.
   - Same operation, stopped halfway: break it at each step and confirm nothing partial or out of date is presented as done.

7. For a response bug, keep the required field names in one list and assert each key exists (null may be allowed, a missing key is not). Add the field that was missed.

   Read when: the bug is in an API handler with a mock or sandbox mode: [sandbox-mode API tests](references/sandbox-api-tests.md).

8. Run the full suite, then the build or type check. Both come before any model review of the fix.
9. When asked to commit, name the cause in the message.

## Stops

- The test will not fail on the old code after 3 attempts: the bug is not understood. Report that.
- The same failure twice with nothing new learned.
- Reproducing needs live data or a real outside service.

## Done means

- Red output on the old code and green output on the fix, both shown.
- The sibling list, each entry checked, fixed or marked not affected.
- Suite and build pass.
- Lessons about recurring patterns are handed to wrap-up.

## Failure modes

- A loop of assertions over an empty list passes while checking nothing: seed data and assert it is not empty.
- Everything is mocked, so only the wiring between mocks is tested.
- The test depends on test order, the real clock or leftovers.
- One giant test, so a failure does not say what broke.
- Effort goes into coverage of healthy code instead of places that have already broken.
