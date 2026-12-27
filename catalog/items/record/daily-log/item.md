---
name: daily-log
description: "Use when a task is finished or you say log it. Writes a dated journal of what happened, why, what you decided and learned, so it is not forgotten; also project, memory and changelog lines."
---
# Daily log

Four layers, each with its own job, so that a later session can rebuild what happened, why, and what still holds. This is your own log across all work.

## When to use

- A feature, fix, release, research task or decision has just finished.
- You ask to log it, note the day or sync your notes.
- A working session is closing with something worth keeping.

## Not for

- A session entry inside one project's own log only.
- Trivial edits and quick questions.
- Notes for another person who will continue the work.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | user |
| roles | none |
| gate | plan and per-action |
| isolation | none |

1. Get today's date from the system (`date +%F`, or `Get-Date -Format yyyy-MM-dd` in PowerShell). Do not infer it from the newest file, the commit history or the conversation. Work that crosses midnight is where entries land under the wrong day.
2. Find the destinations: the notes folder, the project log, the long-term memory file, the changelog and any current-state page. List each to prove it exists, then read its top and bottom for order and entry shape. A path written in an instruction may be out of date.
3. Draft only the layers that apply:

| Layer | When | Content |
|---|---|---|
| Journal, one file per day, titled with the date | always | short prose: what happened, why, links, what you learned, mistakes and disproved assumptions included |
| Project log | the work produced a deliverable | at most 15 lines in the shape below |
| Long-term memory | a fact or preference will matter after this week | the fact only, no events |
| Changelog | a feature, decision, deployment or notes-structure change | one line |

Project log shape, unless the file already has its own:

```text
## <date>: <what the work was>
State: finished, ongoing or stuck
Shipped:
Chose:
Open:
Touched:
```

4. If a current-state page exists and the phase, next step or blockers moved, draft an in-place update of those lines.
5. Show every entry as a proposal: target file, place in it, exact text. Mark anything you did not verify as "unverified". Leave out secrets and other people's private details.
6. Write what was accepted, editing files in place. A new month file gets its index row if there is an index.
7. Re-read each written place and report every layer as written, not needed or failed.

## Stops

- A destination is missing: say so and offer to create it. Do not invent a folder, and do not start log folders inside a repository that keeps its log elsewhere.
- A destination cannot be written: put the text in your answer and say it is not saved. A "pending" file that nobody owns turns into a silent backlog.
- Notes were moved: search for the old location in templates and instructions before writing to it.

## Done means

Each layer that applies holds its entry under the system date, and the report names all four with their state. Logging one of two required places is not done. Hand lessons to wrap-up.

## Failure modes

- A commit count ahead of the main branch or a branch tip hash in an entry: the next commit makes it false. The id of already merged work is fine.
- "Fixed" written for something that was only edited. Later work builds on it.
- A second copy of a file made because the original was hard to find.
