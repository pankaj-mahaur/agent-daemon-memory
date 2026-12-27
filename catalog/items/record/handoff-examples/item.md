---
name: handoff-examples
description: "Use when you want to see how a handoff to the next session or person should read. Invented before and after lines for each section, so a cold reader can start at once."
---
# Handoff note examples

Every example is invented, about a made-up library lending app. Copy the shape, not the names.

Judge each line this way: a newcomer reads it and begins work at once, needing nothing further from you.

## Context

- Weak: *Did some work in the repository and it looks all right.*
- Strong: *The lending app is getting overdue reminders: each night a job picks late loans and lines up an email for each. The job now exists. Target: switch it on at a single branch library.*

Why: a reader learns what is being built, how it works and when it counts as done.

## Open first

- Weak: *Have a look around the code.*
- Strong: *Open `jobs/overdue.py` first.*

Why: one file gives the reader a place to begin; a list of many makes them choose.

## State

- Weak: *Changed several files, tests pass, more to do.*
- Strong:
  - Done: `jobs/overdue.py` picks loans past due; `python -m pytest tests/test_overdue.py` passed 6 tests on 2030-03-14 at 14:10 UTC.
  - In progress: `mail/templates/overdue.txt` written, not yet connected to the job.
  - Blocked: sender address, requested from the operations contact on 2030-03-14 (ticket OPS-214).

Why: "tests pass" without which, and when, cannot be trusted. Say what is written but not wired.

## Next action

- Weak: *Continue the work.*
- Strong: *Run `python -m jobs.overdue --dry-run`. Expect one line per overdue loan and no mail. If the list is empty, check the time zone used for the due date in `jobs/overdue.py`.*

Why: one step, a command, an expected result and where to look on failure.

## Decisions

- Weak: *Went with a nightly job.*
- Strong: *Reminders run as a nightly job, not at the moment a loan falls due: one run is easier to check and to repeat.*

Why: with the reason written down, the reader can tell whether it still holds.

## Dead ends

- Weak: *Tried some other things, no luck.*
- Strong: *Sending mail from inside the loan page: the page waited for the mail server and timed out. Do not go back to it. The user ruled out text messages for now.*

Why: what failed, why, and the limits set stop the next session from repeating them.

## Open questions

- Weak: *Some things are unclear.*
- Strong: *Should returned-but-unpaid loans get reminders? Assumed no (fairly unsure). The desk lead decides. See `docs/fees.md`.*

Why: the reader can proceed on the assumption and knows who overturns it.

## Verify

- Weak: *Everything should work.*
- Strong: *`python -m pytest tests/test_overdue.py`, expect 6 passed (seen on 2030-03-14). Sending real mail has not been observed.*

Why: the reader can check the claim and knows what was never seen to work.

## What to leave out

- Weak: the full diff pasted in.
- Strong: *Touched: `jobs/overdue.py` (new), `mail/templates/overdue.txt` (new), `settings.py` (schedule).*

Why: the repository already keeps every change. Link a plan or ticket rather than repeating it, and leave your step-by-step diary out.

## File name

- Weak: `handoff.md`, overwritten by the next session.
- Strong: `handoff-2030-03-14T16-05-00Z.md`.

Why: the names list oldest to newest, and leaving out colons keeps them valid on any disk.

## Suggested tools

- Weak: *Various skills may help.*
- Strong: *A debugging routine, if the dry run lists nothing.*

Why: suggest three or fewer, and name the job each one is for.
