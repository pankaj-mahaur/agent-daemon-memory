---
name: test-first-loop
description: "Use for TDD or test-first work: tests written before the implementation, in small steps, for a new feature such as an endpoint or a limit, or to reproduce a bug before fixing it."
argument-hint: "[behaviour or bug]"
---
# Test-first loop

One behaviour, one test, one small change. The two things that go wrong: writing all the tests before any code, and accepting a red that failed for the wrong reason.

## When to use

- A feature, endpoint or rule is being added and tests should come first.
- A bug is being fixed and a test should reproduce it before the fix.

## Not for

- Adding tests to old code that already works: record its current behaviour first, a separate job.
- A bug already fixed that needs pinning and its sibling paths probed: regression test work.
- A throwaway spike.
- Doubting tests that are already green: use test-harden.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | light |
| scope | project |
| stop | check: every listed behaviour has a passing test and the suite passes; caps; stagnation: the same failure twice with no new idea |
| caps | rounds 15, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | plan, per-action |
| isolation | none |

A round is one behaviour. The loop ends `converged`, `capped` or `not converged`. Also stop after 2 hours or the person's own limit. `{test command}` runs the tests; find it and its single-test filter in the project manifest, or ask once.

1. Read the project's terms and recorded design decisions for this area, so test and interface names match.
2. Show the person the public interface that will change and an ordered list of behaviours ("rejects an expired code", not "add an if"). Spend the list on critical paths and tricky logic. Wait for approval.
3. Make the first behaviour a tracer bullet: the thinnest path through every layer involved.
4. Write one test through the public interface, named as a sentence about behaviour, with arrange, act and assert visibly apart. Arrange over about 6 lines: extract a factory or fixture. Two calls in act: two tests.
5. Run it and read the failure. A wrong value, or the function or route you have not written yet, is red. A typo, a bad import inside the test or a broken setup is not: fix the test and rerun. Show the red output.
6. Write the least code that passes. A hard-coded value is fine; the next behaviour forces the general one. Build nothing a test has not asked for.
7. Run the one test, then the whole suite.
8. Refactor only on green. Look for what made this change harder than it needed to be, such as a misleading name, a rule written in two places or a boundary in the wrong spot. Change one thing at a time and run the tests after each. If a test breaks, you either changed behaviour (undo) or the test depends on internals (fix the test).
9. If the project wants checkpoint commits and the person agrees, commit red and green separately (a refactor may be a third) and do not squash before review.
10. Pick the next behaviour using what this one taught.

Choose the level per behaviour:

| Level | Use for |
|---|---|
| unit | pure functions, branching, transforms, validation |
| integration | database queries, a handler through the full request cycle, middleware chains, files; double only the outside service |
| end to end | one per critical journey, or where parts that passed alone broke together |
| none | constants, type definitions, generated code, one-line wrappers |

Before saying done:

- Each behaviour had a test that was seen to fail first.
- The suite passes, also in shuffled order if the runner offers it.
- No real clock or randomness; no rows, temp files or globals leaking between tests.
- For a bug: with your own fix reverted by hand (keep a copy of it), the test fails; put the fix back and it passes.
- Run the memory plugin's trust check (<<shipped:verify-trust>>) on the diff: weakened, skipped or deleted tests, and mutation on changed lines only if a tool is already installed. Report "not run" as not run.

Read `references/testable-design.md` when the code resists testing, and `references/cycle-examples.md` to see one cycle in TypeScript, Python or Go.

## Stops

- The behaviour list is not approved: do not write tests yet.
- A cap or stagnation is reached: report what passes and what remains.
- No failing test can be written for a bug: the bug is not understood yet; go back to investigating (<<item:debug-triage>>).
- The only way to green is to change or remove an existing assertion: ask first.

## Done means

- Every approved behaviour is covered and the final suite output is shown.
- The trust check result is reported as printed, or as not run with the reason.
- A lesson about testing this code was offered at wrap-up.

## Failure modes

- A stack of tests before any code leaves them all red at once: there is no single next step, and one wrong guess about a signature is copied into every one.
- Mocking your own classes, or asserting call counts and order: a rename breaks the test though nothing changed.
- Reading the database to check what the interface can show: create, then read back through the interface.
- Every collaborator mocked: a wrong query or payload still passes.
- One giant test per feature: the failure does not say which behaviour broke.
- You wrote both test and code, so both can share one wrong assumption; for risky logic have someone else write or read the tests.
- Untested legacy code around the change: do not sweep it all. Pin the current behaviour of the part you touch, even if odd, and grow from there.
