---
name: checklist-harness
description: "Use when many records, suppliers, documents or files must each be looked at and it will not finish today. A checklist file organises the work: which are done, which are next, none ticked unchecked."
---
# Checklist harness

For a fixed list of pieces of work done over many sessions: documents to review, profiles to fill, audit points, assets to catalogue. It stops items from being reworded, merged, dropped or ticked off unchecked.

## When to use it

Use it when the list is known, the work outlasts one session and each item stands mostly alone.

Skip it for work that fits one session, open research with no fixed list, items that depend heavily on each other, and code features with runnable tests (<<item:feature-list-run>> fits those).

## Before the first session

Write the contract once, at the top of the progress file:

| Line | Content |
|---|---|
| Goal | one sentence |
| Unit | what one item is |
| Stop | a condition a person or a command can decide |
| Budget | sessions, time or spend, set from the item count and agreed before starting; the first one reached ends the run. With none agreed, a first stretch of 5 sessions or 2 hours, then report progress and ask whether to continue |
| Hard stops | publishing, sending, deleting, spending; the same failure twice; a done item found wrong again |

## The checklist file

```json
{
  "items": [
    {
      "id": "doc-01",
      "description": "Review the refund page against the current terms",
      "check": "Amounts and dates match the terms",
      "status": "pending",
      "note": ""
    }
  ]
}
```

- `status` is one of `pending`, `in progress`, `done`, `blocked`.
- Only `status` and `note` are edited. `id`, `description` and `check` are fixed once written.
- Adding or removing an item takes the person's agreement, with a line in the progress log.
- Write each `check` so that two people would give the same answer. "Looks fine" is not a check.
- Keep notes to one line. A long file is easy to break.

## One session

1. Read both files. Do not rely on memory of earlier sessions. Save a copy of the checklist before the first edit.
2. If an item is `in progress`, finish it or set it back to `pending`, and log which.
3. Pick one item and set it to `in progress` before touching it.
4. Do the work, then run its check.
5. Set `done` only if the check passed. Otherwise set `blocked` with the reason in `note`.
6. Parse the JSON again and compare it with the saved copy. Only `status` and `note` may differ, apart from additions or removals the person agreed to. If it does not parse or anything else changed, restore the copy and redo the status edit.
7. Append one line to the progress log, then end the session.

```text
<date> | <item id> | <what was done> | check: <result> | next: <item id or question>
```

The log is append-only. Correct an earlier line with a new one.

## Ending the run

Write a closing block: why it stopped (all done, budget, hard stop), the items still open or blocked, and the budget used.

## Traps

- Several items in one sitting: later ones get a shallow check and the log stops being true.
- Changing a `check` so that an item passes. If the check is wrong, mark the item `blocked` and ask.
- Writing the log only at the very end of a long session: a cut-off leaves no trace.
