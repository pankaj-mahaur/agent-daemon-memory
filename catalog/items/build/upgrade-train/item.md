---
name: upgrade-train
description: "Use when moving a pinned engine, SDK or core library to a new version that could change behaviour. Diffs the interface, greps removed names, runs fake and real tests, smoke-checks, reads CI."
argument-hint: "[dependency] [target version]"
---
# Upgrade train

Target: $ARGUMENTS

Move one exactly pinned dependency your product is built on to a new version, with evidence for each thing it can break. Green mocked tests prove the least: they replay what the old version did.

## When to use

- A bot or a person wants to bump a runtime, engine, SDK, protocol or core framework.
- Several releases have piled up behind the pin.
- A past upgrade broke something that the test suite passed.

## Not for

- Deciding whether to add, replace or remove a package.
- Judging whether a security advisory affects you.
- Tagging and publishing your own release.
- A restructure of your own code that must not change behaviour.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one pinned dependency per run |
| scope | the pin, the code it forces to change, fixtures, notes |
| roles | none |
| gate | plan after the interface diff; per-action before merge, tag or publish |
| isolation | branch |

1. **Record the start.** Current and target version, the pin and lockfile, and a test run on the old pin. Note what already fails. Gate: a baseline is written.
2. **Read what changed.** Release notes for every version crossed, then a mechanical diff of the interface you use: schema, types, command list, config keys, event names. Notes omit things; the diff does not.
3. **Sort the diff.** Removed or renamed: search your code for each name, and each hit is required work. Added: find the additions you must answer, such as a new request type, event or approval that would otherwise hang or be dropped. Behaviour-only notes: write a check for each one you rely on.
4. **Stop for the plan.** Show the list of required changes and the risks.
5. **Bump one pin**, exact, with the lockfile. Read what the package manager changed besides it.
6. **Test in two rows.** Fakes and mocks first, then tests against the real new binary or service. Report them separately, with anything skipped and why.
7. **Re-record fixtures** captured from the dependency, on the new version, and read their diff. An unexplained change is a finding, not noise. Put the version in the fixture name.
8. **Check settings that fail quietly:** telemetry, update checks, permissions and privacy keys. A renamed key may be ignored; confirm the effect, for instance by watching which hosts are contacted.
9. **Smoke it** in a new scratch project, never your repository: one real task through the main path, then run the resulting tests yourself.
10. **Read CI job by job.** A green run can hold a failed non-blocking job, a skipped one or a cancelled one. Name each platform that did not run.
11. **Close.** Add a changelog line naming the new version, record behaviour you now rely on next to its check, and hand over for review.

For several dependencies, run one car at a time: finish or drop each before the next, so a failure has one suspect.

## Stops

- The baseline is already red in the area being upgraded.
- A removed feature has no replacement.
- A smoke or real test would need paid calls or live accounts you have not allowed.
- Before merge, tag or publish.

## Done means

- Every removed name is searched for, with the result shown.
- Fake and real test results are reported separately.
- The smoke task passed on your own check, not on the tool's claim.
- Each CI job has a stated result.
- Lessons go to wrap-up, especially behaviour the next upgrade must recheck.

## Failure modes

- Merging the bot's pull request on its green mark alone.
- Updating expected output until tests pass, which records the regression as correct.
- Upgrading your personal global install while the project runs a different, bundled one.
