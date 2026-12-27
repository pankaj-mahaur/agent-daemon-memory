---
name: session-docs-sync
description: "Use when a multi-step session ends: update the docs and notes: put the whole conversation's decisions, outcomes and lessons in the right files, edit in place and check that the numbers agree."
---

# Session docs sync: end a session so that the files alone brief the next one

Work out what to record and in which place, whatever the session was about: code, research, outreach or planning.

## When to use

A session of several steps is closing, or the user wants notes and docs brought current.

## Not for

- One verified change that made some documents stale: update only those.

## Steps

1. **Orient.** Take today's date from the system, not from file names. Locate where this project keeps its notes: the instruction file, a docs folder, status file, changelog and backlog. With no such system, put a handoff block in your reply. Read each file first, then edit.
2. **Go back over all of it,** beyond the latest task, and group what happened:
   - Results: things delivered or sent, with the counts and confirmations you really saw
   - Left undone or abandoned, with the reason
   - Waiting for the user: a date, a login or a decision
   - Choices and preferences the user voiced
   - Where the user corrected you
   - How things work: traps, limits of tools, sequences that succeeded
   - Figures: status and totals
   Write down only what you checked, and label anything else unverified.
3. **Send each topic to one file.** The dated log takes what happened today; the status file takes project state and results; lasting facts and choices belong in the memory or decisions file; traps and how-to steps in that area's playbook or docs; new skills or folders in the changelog and indexes.
4. **How to write it.** Edit the existing file and never start a `-v2` copy. Give full dates and exact counts, and mark status plainly. Leave out secrets, one-time codes, home addresses and card numbers. Create a sync file only when the user asks for one.
5. **Tidy.** Where a folder holds dated files, open its README with a table that indexes them by type. Renaming or moving breaks links, so do it only on request, then repair each link and note the change.
6. **Check.** Reread what you edited. A figure stated in several places has to match in all of them. Hunt for old totals and leftover "pending" lines, and refresh each "updated" date. From the files alone, a new session should learn what is finished, what waits and how to repeat the work.
7. **Report in a few lines:** that the sync is done, the files touched, the changes, what still waits on the user, and that no commit was made unless one was requested.

## Stops

- Moving or renaming files waits for the user to ask.
- A commit waits for the user to ask; the push is the user's.

## Done means

The files alone tell a fresh session where things stand, and the report lists what changed.

## Examples

- After research: results land in the project status file, unreliable sources are noted with that area, and the unanswered question is listed as pending on the user.
- After a release: README and changelog describe the build that shipped, the plan part carries a done mark and date, and the push command is shown for the user to run.

```print
git push -u origin <branch>
```

## Failure modes

- A summary that covers only the final task.
- A plan or hope written down as something that happened.
- Changes made to vendored or generated copies.
- Slipping a commit or push into the sync. Requested docs get written straight away; commit only on request, naming each file to stage, and leave every push to the user.
