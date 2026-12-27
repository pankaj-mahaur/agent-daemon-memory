---
name: backlog-grooming
description: "Use when work is only to be listed, with no planning or code: add it to the backlog or todo list, defer, reprioritise, mark what shipped and tidy stale rows. Typed only."
argument-hint: "[the items to add, or 'reconcile']"
---

# Backlog grooming: listing is not building

Input: $ARGUMENTS

The costly mistake here is starting work on an idea you only wanted written down. Until you ask for a build, this recipe changes the list and nothing else.

## When to use

- You are listing, sorting or deferring work, and the talk is about the backlog.
- You ask to reconcile the backlog with what has been done.

## Not for

- Building or planning one of the items now.
- Ranking which item to build next.
- Recording why an idea was rejected for good: <<item:out-of-scope-log>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one row per item you name |
| scope | the backlog file, plus the commit log when reconciling |
| roles | none |
| gate | part: a report after each batch of added rows, with no wait; per-action before creating a file or moving rows to the Closed or Done section |
| isolation | none |

1. **Stay in listing mode.** Any "add", "also" or "one more" now means a new row, even if the words would normally start a build recipe.
2. **Locate the list.** Use what the project already keeps: a backlog file, a page in the docs or a heading in the plan. If there is nothing, ask a single time for a location.
3. **Write one row for each idea** and append it straight away. Give it the next free id, then:
   - item: the result wanted, in your terms, shortened ("the report can be downloaded as CSV")
   - state: *open*, *doing*, *done* or *dropped*
   - gate: *ready*, *needs approval*, *blocked on X* or *after a named event*
   - owner: who acts next, or *unassigned*
   - why: who wants it, or why it was raised or put off
   - date added, and size only when you state it

   A list with its own columns keeps them.
4. **Add nothing of your own:** no sketch of a solution, no breakdown, no guess at effort.
5. **Leave a trail for half-done work.** Note in its row what stopped it, so nobody repeats the dead end.
6. **Reprioritise when told.** Move or re-mark only the rows you name, to the order or gate you give, and note why in the row.
7. **Reconcile when asked.** Check rows against commit history and session notes. Show the rows that shipped with their commit hashes and wait for a yes, then move them to the Closed or Done section with date and hash. None are erased.
8. **Report briefly:** the ids added or changed and how many rows need approval.
9. **Switch to building only on a clear request,** for example "start B-019".

Example: "also let people export the report as CSV" becomes row B-019, "The report can be downloaded as CSV", open, needs approval, answered with "Added B-019; 7 rows need approval."

## Stops

- There is no backlog file and you have not said where it goes.
- A row looks done but no commit shows it: list it and ask.

## Done means

Every idea you named has a row in your terms, no code or design was produced, and you were told what changed. Pass lasting lessons to wrap-up.

## Failure modes

- Planning or coding an idea that was only meant to be listed.
- Opening a second list beside the one the project has.
- Growing a small wish into a larger feature while wording it.
- Erasing shipped rows, which loses the record of what was done.
- Recommending what to tackle next when nobody asked.
