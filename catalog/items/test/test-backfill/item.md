---
name: test-backfill
description: "Use when you must change or restructure code that has no tests. Pins today's behaviour with characterization tests, then widens coverage outward from each change."
argument-hint: "[file or module] [the change you need]"
---
# Test backfill

Make untested code safe to change: record what it does now, then grow the tested area from whatever you touch next.

## When to use

- A module without tests has to be modified.
- You want tests in place before a refactor.
- Old code must change and nobody is sure what it does.

## Not for

- Writing tests first for a new feature: use `test-first-loop`.
- A reported bug you can reproduce: use `regression-test-for-bug`.
- Strengthening tests that already exist: use `test-harden`.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | standard |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Name the change and the code it touches; that bounds the work. Run {test command} and note what already passes.
2. Rank targets by risk times change frequency, using version history. Money, sign-in, permissions, data writes and core rules come first. Generated code, third-party internals, type definitions and thin wrappers come last or not at all.
3. Read the coverage report to find lines and branches nothing runs. A line run without an assertion protects nothing, so use the number as a map.
4. Find a seam: a place to observe or substitute without rewriting logic, such as a parameter, constructor argument, module boundary or public entry point. If none exists, pass the clock, client or random source in, with a default so callers stay unchanged. Show that edit and wait for a yes before making it. Keep it separate and reviewable.
5. Before touching behaviour, call the code with normal, boundary and bad inputs and assert what it returns, raises, writes or calls. When you do not know the result, assert a wrong value on purpose, read the failure, record the real one.
6. Record behaviour that looks wrong as it is, mark the test name as current behaviour and suspected fault, and report it. Do not fix it in this step.
7. Substitute only at system boundaries: external services, time, randomness, sometimes files. A real test database often beats a fake. Leave your own collaborators real.
8. Use snapshots only for small stable output that you read in full, with times and random ids removed.
9. Prove each test can fail: break the code in a scratch copy or flip the expectation, see red, restore. Run several times in random order to catch order, clock and shared-state dependence.
10. Show the plan for the change, with the files and behaviour it alters, and wait for a yes before editing production code; ask again for any edit outside it. Then make the change. Characterization tests stay green except where you meant to change behaviour; edit those visibly. Write new behaviour test-first.
11. Stop at what this change needs. Later changes add their own tests.

Name tests after behaviour ("rejects an expired token"), with arrange, act and assert visible. For UI code see [the React notes](references/stack-react.md).

Example: a price function rounds wrongly for one input. The test records the wrong figure and says so; the fix lands later as its own change and flips that assertion.

## Stops

- The code cannot be run under test without a large rewrite: propose the seam and ask.
- The expected behaviour matters and nobody can say what it should be: record current behaviour and ask before changing it.
- A test would need live data or a live service: use a copy or a fake.

## Done means

- The touched behaviour is pinned by tests that have each failed once.
- No production line changed before its test existed, apart from a declared seam edit.
- Suspected faults are listed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Fixing a suspected bug while capturing it, which silently changes what callers depend on. This is the costliest trap.
- A sprint to test everything, which yields low-value tests.
- So much mocking that only the glue between mocks is checked.
- Refactoring first to make testing easier.
- Chasing a coverage percentage.
