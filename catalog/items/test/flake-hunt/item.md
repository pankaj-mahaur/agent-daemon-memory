---
name: flake-hunt
description: "Use when the same test passes on one run and fails on the next: measures how often, reproduces it, finds the race, shared state or polluting test behind it, and proves the fix with repeated runs."
argument-hint: "[test name or file]"
---
# Flake hunt

A rerun that goes green proves only that the test is not always red. Get a rate, find the cause, then beat the rate.

## When to use

- A test sometimes passes and sometimes fails with no code change.
- A test is green on a developer machine and red only on the build server.
- A suite turns red when run in parallel or in another order.

## Not for

- A test that fails every time: that is ordinary debugging.
- A build or install that always fails: triage the build.
- A running service that goes up and down: diagnose the service.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | light |
| scope | project |
| stop | check: repeated runs clean under the failing condition; caps; stagnation: the same failure twice with no new evidence |
| caps | rounds 5, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | per-action |
| isolation | none |

A round is one fix attempt (`rounds`). The loop ends `converged` (clean repeated runs), `capped` or `not converged`; never call a capped loop converged. Also stop after 2 hours. `{test command}` runs the chosen test.

1. Record the commit, the exact command, the test name and the first error of a real failing run. Save that run's logs and artifacts before any rerun.
2. In a fresh clone or worktree, install dependencies and rebuild native modules first: a mismatched one looks like a random failure. Turn automatic retries off and run `{test command}` 10 times. Write down failures out of runs. Take the repeat, order and worker options from `references/runners-and-leaks.md` or the runner's help, or loop in the shell. Never repeat against shared data, production or anything that costs money.
3. Never fails alone? Widen one thing at a time, with the same number of runs: the whole file, the whole suite, shuffled order (record the seed), parallel against serial, then the build server's conditions (runtime version, clean install, its variables, fewer CPUs, time zone). If every condition stays clean, estimate the rate from past build server runs and raise the count to about 3 divided by that rate, under the condition closest to the real failure. If it still does not fail, report it as not reproduced; do not guess a fix.
4. Order matters? Run half of the earlier tests before the victim, keep the half that still breaks it, and repeat until one polluter is left. Then find what it leaves behind (leak table in the same reference) and fix that test, not only the victim.
5. Name the class with evidence before editing:

| Class | Fix |
|---|---|
| timing or race | wait for the exact condition; start listening for a response before the action that causes it |
| changing data: random, clock, unordered results | fixed input and seed, controlled clock, sort when order is not the behaviour |
| shared state: singletons, rows, files, variables, mocks, fake timers | fresh data per test, restore what you change, unique names per worker |
| outside service | a fake at the boundary, with a real-service check kept elsewhere |
| machine difference | look up the symptom for that OS or runner, then remove the assumption |

6. Change one thing. If the product itself can show a user the wrong order or stale data, fix the product, not the test.
7. Prove it under the condition that failed. With failure rate p you need about 3 divided by p clean runs for about 95 percent confidence: a 1 in 50 flake needs about 150. Then run the full suite once.
8. Report the rate before and after, the conditions, the class, the change and what was not checked.
9. Still unresolved at the stop: propose quarantine with an owner, an issue reference and an expiry date. Quarantine only after trying to reproduce. Use a visible skip or a non-blocking run, and say which behaviour is now untested. The user decides.

## Stops

- A cap or the stagnation rule is reached: hand over the attempts and the evidence.
- Reproducing needs a shared or paid environment: ask first.
- The fix would remove or soften an assertion: ask first.

## Done means

- The cause is named with evidence and the repeated runs are clean, or a quarantine proposal with all three fields is handed over.
- Retries and temporary logging are back as they were.
- A cause that could recur elsewhere was offered at wrap-up.

## Failure modes

- A sleep or a longer timeout lowers the rate and leaves the race.
- Ten clean runs say little about a test that fails 1 time in 50.
- Skipping only on the build server removes the check where it was catching something.
