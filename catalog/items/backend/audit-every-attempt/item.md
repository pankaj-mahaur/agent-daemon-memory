---
name: audit-every-attempt
description: "Use when a scheduled job, hook, watcher or pipeline runs with nobody looking, or an empty log cannot say whether it fired. Records each run on every exit path, skips too."
---
# Audit every attempt

A log that records only successes cannot tell "never started" from "ran and found nothing" from "crashed". Write one record on every way out, so that no record means one thing: the code did not run.

## When to use

- You are building a hook, scheduled job, queue worker, sync or daemon that runs with nobody watching.
- Someone asks "is it doing anything?" and the log is empty.

## Not for

- Free-form debug output for the incident in front of you. That is logging.
- Judging whether a test or gate can fail at all.

## Steps

1. List every way out of the handler: each early return, filter, "nothing to do", caught error, uncaught error and timeout. A forced run, where someone overrides the filter, leaves by these same ways.
2. Fix the status set. It says how the attempt ended. Keep it closed:

| status | Meaning |
|---|---|
| skipped | it ran and chose not to process |
| ran-empty | it processed the input and found nothing to apply |
| success | it did the work |
| error | it failed; `reason` says how |

3. Give each record these fields: `ts`, `status`, `reason`, `source` (hook, cli, cron, api), `forced` (true or false), `input_*` (path, size or count), `output_*`, `duration_ms`, `version`. No secrets and no raw input content.
4. Route all of them through one append function. Call it from a single wrapper around the handler (a `finally`, or a top-level `try` that records after a normal return and also in its `catch` before re-throwing), so a new branch cannot forget it.
5. One attempt, one line. Do not write a start line and an end line that must be joined, and do not record each turn of an inner loop; record the run with counts.
6. Choose storage by volume:

| Records per day | Store |
|---|---|
| under 10 | a JSON Lines file, rotated at 5 MB |
| 10 to 1000 | the same, plus a status command that prints the last 20 |
| over 1000 | an embedded database, indexed on time and status |
| over 100,000 | a log service |

7. Keep the file next to the project's other state and write its path in the docs.
8. Prove it: run one case per status, and one forced case that fails, in a scratch setup and {test command} if the project has tests. Each case must add exactly one line.

## Stops

- The audit write itself fails: report it on the error stream and let the original result or error stand. Recording never changes the outcome.
- The record would need personal data or a token to be useful: store an id or a size instead.

## Done means

- Every exit path on your list produced one line in a test run.
- A status command or a documented one-liner shows recent attempts.
- A reader can tell the four statuses and "no line" apart.

## Failure modes

- The error path records and then swallows the error.
- A forced or dry run takes a shortcut around the wrapper.
- A process killed from outside writes nothing, so it looks like "never ran". If that matters, compare the scheduler's own history.
- Status turns into free text and can no longer be counted.
