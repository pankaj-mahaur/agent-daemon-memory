---
name: weekly-review
description: "Use when a week or month ends, a release nears or notes go stale: a 20 minute tidy check of lessons, docs, backlog and the hand-over note, ending in a short note and at most three proposals."
---
# Weekly review

A short upkeep pass over a project's own records, so that the next session can trust them. It checks notes and memory. It does not report what shipped.

## When to use

- A week or month is ending, or a release is near.
- Notes, backlog or the hand-over note may have drifted from what is true.

## Not for

- What shipped and slipped over a period: that is a periodic review.
- Closing one session (wrap-up) or looking back on one session (a retro).
- Checking every document in depth: that is a docs audit.

## Steps

Time box: 20 minutes unless the user says otherwise. Run each step below at most once. Give every step a result line or `skipped: <reason>` (no such record, out of time, left out by the user).

1. **Scope.** Find which records exist by opening them. A document saying a log or check runs is not proof that it was ever built. Note the date of the last review and the last release marker.
2. **Waiting lessons.** Count what is queued for the user and the age of the oldest. A queue that only grows is a finding. Raise a lesson only when the same correction happened more than once. The user accepts lessons; you do not.
3. **Stale facts.** Recheck dated or version-bound lines in instruction files and docs, starting with those older than the last review, against the code, the tool's own output or official documentation. Mark the rest `unchecked`.
4. **Notes.** Look for duplicates and superseded entries. Propose merges and retirements.
5. **Skills and commands.** Quick pass for unused ones, overlaps and broken links.
6. **Unreleased work.** Compare the changelog's unreleased section with the commits since the release marker, reading only. List commits with no entry and entries with no commit.
7. **Backlog.** List items in progress with no change since the last review, finished items still open, and waiting items. Keep "free to start" apart from "waiting on someone's approval".
8. **Hand-over note.** Test the pinned next step against the latest log and commits. A newer log beats an older backlog entry.
9. **Health numbers.** By default read, where the record exists: lessons waiting and the oldest age, backlog items open and in progress, notes held, and the time of the newest log entry. The user may name others. Read each count from the store that holds the data, not a cache or a filtered view: a wrong scope can show a tiny number over a large store. Ask the store behind each number directly. A count unchanged since last time is a possible stall. For a check added recently, feed it a broken input once, on a copy, and confirm it complains.
10. **Review note.** Write at most about 1000 characters in the project's record folder, after finding any earlier note there; with no folder, put it in the reply only.
11. **Recurrence.** Only if asked, print a schedule line for the user to install.

```text
Review <date> (previous: <date or none>)
Run: <steps>   Skipped: <step: reason>
Health: <name: number, change>
Proposals (max 3): 1. 2. 3.
Lessons waiting: <count, oldest age>
Retired: <items, or none>
Open risks: <...>
Next week: <one line>
```

## Stops

- Propose at most three changes, the ones that matter most; waiting lessons do not count toward the three. Apply, delete or retire nothing until the user says yes.
- Fixing is separate work. Note the problem and move on.
- Time box reached: stop and mark the remaining steps skipped.
- Never create a scheduled job yourself.

## Done means

- Every step has a result or a skip reason.
- The note exists, with numbers read in this pass.
- "All clear" appears only if nothing was skipped and nothing was found.

## Failure modes

- One overall health signal stays green because other parts keep it moving, while one part has been broken for days.
- A tool exits successfully while doing nothing. Look for a positive sign that it worked, such as a new entry with a recent time.
- A sentence about intent is read as an outcome and copied into the note as done.

Without version control, step 6 is skipped and said so. Without a memory or skill system, skip steps 2, 4 and 5 the same way.
