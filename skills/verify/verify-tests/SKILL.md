---
name: verify-tests
description: "Proves code changes work with tests that would fail if the code were wrong. Use after changing code, before saying done or fixed, when writing, fixing or reviewing tests, after a bug fix (red then green), or when the user asks to test, verify or check a change. Picks the technique (unit, functional, component, regression, smoke, coverage, mutation, property-based, fuzz), runs the repo's own runner, and reports evidence: command, exit code, counts."
when_to_use: "Code files changed this session and no test has run since the last edit; a bug fix needs a regression test; tests were added or edited and need a trust check; the user says test it, verify, check, prove it, does it work, run the tests."
disable-model-invocation: true
user-invocable: false
---

# Verify tests

Prove the change works. A claim of "done", "fixed" or "passing" needs fresh evidence from this session: the command, its exit code and the pass/fail/skip counts. No evidence, no claim.

## The loop

1. **Detect** how this repo tests: read `references/_core.md` (detect step). Use the repo's runner and scripts first; never invent a new one.
2. **Pick techniques** for the diff with the table below. Read only the reference files you pick.
3. **Setup gate**: a new dependency, config file or CI job is not yours to add unless the user asked for it: name it in the report and go on. Prefer built-ins (`node:test`, `unittest`, `go test`).
4. **Run**, inside a time box. Cheap checks on your own (about 60 s total); the full plan is the user's `verify-run` command (about 5 min).
5. **Trust check** every new or changed test (`references/_core.md`): red before the fix, green after, and a hand mutation it catches.
6. **Report** in the format of `references/_evidence.md`. Say what you did not run and why.

## Pick by change

| The diff… | Technique | Reference |
|---|---|---|
| changes logic in a function, class or module | unit | `references/unit.md` |
| changes a path across units (route, handler, CLI command, job) | functional | `references/functional.md` |
| changes a UI component's props, state or rendering | component | `references/component.md` |
| fixes a bug | regression (always) | `references/regression.md` |
| changes build, config, dependencies or the entry point | smoke | `references/smoke.md` |
| adds tests and you need to find untested lines | coverage (gap finder only) | `references/coverage.md` |
| adds or edits tests and you need to judge them | mutation | `references/mutation.md` |
| has an invariant (round trip, idempotence, order, a reference model) | property-based | `references/property-based.md` |
| parses or decodes untrusted input | fuzz | `references/fuzz.md` |

Several rows can apply; run the cheapest first. Docs-only or comment-only diff: say "no applicable technique: docs-only change; ran nothing". That is never a pass.

## Hard rules

- Never edit a test to match buggy output. Never delete, skip, `.only`, `xfail` or loosen a test to get green. If a test is wrong, say why in the report and leave it.
- Never retry until green. A test that passes on retry is flaky: report it, don't hide it.
- Never mock the unit under test. Mock only what is slow, remote or random.
- No tests in the repo: say so, never report a pass, and offer to add a first test (without new dependencies).
- A pass from another agent or a subagent is a claim, not evidence: check its command and counts against the diff.
- Nothing applicable or a budget skip is reported as such, never as a pass.

## Commands the user can type

- `verify-run` (the plugin's `/…:verify-run`): plans and runs the full set on the current diff, writes a summary file.
- `verify-report`: shows the last summary.

## Before you say done

Call the `verify_status` tool (read-only): the last verify run's verdict and age, and the last recorded test run. No run, a run older than your last edit, or any verdict but pass means you have no evidence yet: run the checks first, or say plainly what was not verified.

While a verify run is active, the trust guard records it when an edit adds a skip, only or xfail, drops assertions or weakens one in a test file. Don't work around the question: explain why the test change is right, or change the code instead.

Shared rules, trust check and the test pyramid: `references/_core.md`. Evidence format: `references/_evidence.md`.
