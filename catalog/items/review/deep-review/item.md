---
name: deep-review
description: "Use when you want code, a page, feature, branch or diff checked thoroughly for bugs, or something keeps breaking. Finds root causes, proves them in the source, and fixes after you approve."
---

# Deep review

Findings first, grouped by root cause, ranked, with proof. Review does not mean fix. It needs a shell; subagents and a browser help.

## When to use

- "Review this page properly", "check this feature", "go through this section for bugs".
- A deep bug review of a pull request, or of work by a teammate or another assistant.

## Not for

- The sign-off before commit or release.
- Working through an existing findings list.
- A quick second opinion while building.
- Writing review comments on a person's pull request. Use <<item:pr-review-craft>>.

## Steps

1. State the boundary in one line. Spend about a minute on project instructions, decision records, past review notes and existing tests, to learn what it is meant to do and how to run it.
2. Map it: modules, calls, state, side effects. Trace data from the producer to what is shown or stored, including shared helpers and middleware. Take the shared bug classes, each with a search and a fix, from <<item:bug-class-catalog>>. Past 2 files, hand exploration to a subagent with the bug classes as filters.

| File | Read when: |
|---|---|
| references/web-bug-classes.md | the slice is part of a web application |

3. Run it: start it, use it, run its checks. Use a local or test environment with test data, never live accounts or services. For code from someone you do not know, read its scripts and dependency changes first and run it in an isolated environment, or say it was not run. If it will not start, say so; you have then only read it. Old seed or cached data can look exactly like a bug, so check the data.
4. Open the source yourself for the 2 or 3 heaviest claims. A summary says what code means to do, not what it does. Report nothing you have not checked in source.
5. Pick the depth. Light pass by default (low risk, under about 800 changed lines). Full pass, with several review angles and verifiers told to disprove each finding, for large or risky areas, or when the light pass finds a blocker in one. Verifiers set the final severity. Only your main session edits or posts.
6. Present, grouped by root cause:
   - Critical: wrong data, security hole, crash, broken main flow.
   - Cleanup: fails under some condition, missing error handling, race.
   - Polish: readability, small inconsistency.

   Mark each as bug, suspicious or quality; a preference is not a defect. Give file and line, failing scenario, the offending pattern in one line and the fix direction. Say what was checked and what was not run. Then wait for approval.
7. Plan the approved items by root cause, not by file: one cause with three visible effects is one item. List affected files and any new shared helper. Wait for approval of the plan.
8. Implement only approved items, one cause at a time. Where you can, write the failing test first. Verify after each. Commit per cause only if the user asked for commits; otherwise stage files by name. Search for the same defect elsewhere and report it, without fixing it.
9. Close with a table: findings, root causes, claims checked, not run, what was approved or declined, next slices and recurring traps.

Judging another assistant's review: table each file with what it asserts, whether that holds (yes, no, partly) and the proof. For a colleague's work, write plain comments that can be sent as they are.

## Stops

- After the findings, and again after the plan: wait.
- A change outside the boundary: ask first.
- Nothing serious found: report that. Do not invent a high finding.

## Done means

- Each finding has source-checked evidence and a root cause.
- Every fix was approved and verified, or is listed as not verified.
- What was not run is stated.

## Failure modes

- Trusting a subagent's summary.
- One cause reported as five findings, or only the symptom's file fixed.
- An older problem counted as introduced by this change.
- "Review" taken as permission to edit.

## Project add-on

Empty by default: recurring traps, stack quick reference, shared helpers to reuse, verification commands, next slices. Outside web code, keep the steps and use the project's own bug classes.
