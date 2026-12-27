---
name: proof-by-change-type
description: "Use when picking how to verify a change before calling it done: the proof fits the kind of thing you modified, such as logic, API, UI, data, config, dependency or release."
---
# Proof by change type

Pick the row that matches the change. A change that fits two rows needs both proofs. A passing type check, lint or build shows that code compiles, not that it behaves.

## How far to go

Each level is stronger than the one above it.

1. Reading the code again.
2. Static checks and build.
3. Tests that execute the changed code.
4. Using it by hand, as its user would.
5. Using it with realistic data.

The least to accept: level 3 for behaviour, level 4 for an interface or screen, level 5 on a disposable copy for a migration.

## Code behaviour

| Change | Proof | False pass |
|---|---|---|
| Bug fix | Reproduce first, fix, repeat the same steps; keep a test that failed before the fix | Test written after the fix and never seen failing |
| New logic | Tests on the normal path plus empty and error input, then the whole suite | The new test is never collected by the runner |
| Refactor | Existing tests pass unchanged; every caller found by search still works | Tests edited to fit, or no test covers the moved code |
| Feature flag | Run with the flag on and with it off | Only the new branch is exercised |

## Interfaces and screens

| Change | Proof | False pass |
|---|---|---|
| API or server | Call the running server; check status and body, plus one refused request | An old process still holds the port |
| Web or app screen | Use the feature in a browser or device; screenshot normal, empty, error and narrow width | Stale bundle from cache |
| Command-line tool | Run the built command; check output and exit code, including a bad argument | A globally installed older copy runs |
| Background job | Trigger it, read its effect, then make it fail once and watch the retry | The job was queued and no worker ran |

## Data, config and build

| Change | Proof | False pass |
|---|---|---|
| Schema or data migration | On a disposable copy: apply to an empty database and to the previous state; compare row counts and sample rows | Only the empty database was tried |
| Config or environment | Read the effective value from the running process | Reading the file, while an override wins |
| Dependency upgrade | Clean install from the lockfile, full suite, one real use of the library | Old package still installed or cached |
| Build or pipeline | Run it from a clean checkout; make one gate fail on purpose on a throwaway branch | A step skipped by its condition shows green |

## Risk and release

| Change | Proof | False pass |
|---|---|---|
| Sign-in or permissions | The allowed user succeeds and the disallowed one is still refused | Tested only as an administrator |
| Speed | Same input and machine, before and after, several runs; report both numbers | A warm cache in the second run |
| Deploy | Call the live address and confirm the new build identifier | A cached page returns 200 |
| Docs | Follow the steps as written; open the links | Read through but never run |

Anything that migrates, loads or breaks on purpose runs on a copy or a disposable target, never live. Ask before touching a shared environment.

## Make sure it can fail

Before trusting green, ask what you would see if the change were absent. If the answer is "the same", the check proves nothing. Break the behaviour on a disposable copy, saving the original first, and watch the check go red.

## Report

For each proof give the command or action, the result, and one label:

- Agent-run: you executed it on the current code.
- User-confirmed: the user reports trying it on the current code.
- Inferred: it follows from reading code or from an earlier run.
- Blocked: it could not run. Say why and give the steps for someone who can.

An edit after a run makes that run stale. Scale the effort to the risk: a copy fix needs one look, a migration needs every step.

Exit gate: every done-item is Agent-run, User-confirmed, or accepted by the user as unverified.
