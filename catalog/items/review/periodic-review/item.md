---
name: periodic-review
description: "Use when someone wants a written update on work over a period: daily standup, weekly, monthly or sprint recap, progress report across projects or repos. Read-only."
argument-hint: "[period] [project or list] [reader]"
---

# Periodic review

Request: $ARGUMENTS

A status update is only as good as what you opened to write it. Read, grade honestly, print, stop.

## When to use

- A progress update is wanted for a day, a week, a sprint or since the last one.
- A lead, client or team is due an update.
- Several projects need a "where does each stand, which needs attention".

## Not for

- A short recap while opening a session: use `bearings`.
- Getting yourself current after time away: use <<item:catch-up>>.
- A quick "what is left" or "is it done" on the task in hand: use `progress-check`, with no period report.
- Deciding whether it is safe to stop work: that is a closing audit.
- Tidying or updating records: this run changes nothing.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | one update |
| scope | project |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. **Fix the scope:** start and end of the period, the projects, and the reader. Default to the time since the last recorded review, else the last seven days. For several projects, use one maintained list. If it is out of date, say what it misses. It holds only the work that the update is meant to report.
2. **Open the sources now.** Trust them in this order: repository contents and history; the status part of a plan; review or iteration records; the newest handoff; loose notes. When two disagree, the higher one wins and the update says they disagreed. After a long session or a context reset, open them again.
3. **Stay offline.** Refresh from the remote only if asked, with `git fetch`, never a pull. Otherwise date every remote figure with when it was taken. A file's modification time does not show that its content is current.
4. **Collect per project:** branch, last commit date, uncommitted file count, commits ahead and behind, open plan items, recorded next step, anything flagged. These read without changing anything:

```text
git status --short --branch
git log --oneline --since="7 days ago"
```

5. **Sort into groups,** leaving out any that is empty.
   - Shipped: finished and checked, with the evidence (commit, release, check result).
   - Underway: started and not yet due, with its current state.
   - Blocked or needs you: what waits, and on whom or on which decision.
   - Slipped: planned for the period and not done, with the recorded reason or "reason not recorded".
   - Next: at most three, in order.

   Add one line with the main risk, or say that the records show none. Without a plan, say there was nothing to compare against and leave out Slipped.
6. **Grade honestly.** Work written but not verified is "written, not verified". A good period still gets one sentence on what was not done or not checked.
7. **Money or metered resources:** give used, left, and whether anything is still billing.
8. **Print.** For a non-technical reader write four lines: the goal or problem, what is different now, one way to check it, what they must do (may be "nothing"). Explain a system term by an everyday comparison followed by its real name. A forwarded update is plain text in the reader's language. Anything the reader must decide gets its own line, outside any table.
9. **Stop.** No session retelling, no file list, no new work. Offer at most one next step. Save to a file only if asked, and give the path.

## Stops

- The period or project is unclear and the default would mislead: ask one question.
- A listed project cannot be read: report it as unread, do not guess.
- A request to fix something that the review turned up: finish the update first; the fix is a separate task.

## Done means

- Every line rests on something opened in this run.
- Shipped items name evidence; unverified work is labelled.
- Remote figures are fresh or dated.
- Nothing in any repository or record changed.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A diary of sessions instead of the current state.
- A slipped item left out, or activity counts in place of results.
- A long headed report when four lines were asked for.
- Asking the reader how far along the work is, when the records say.
