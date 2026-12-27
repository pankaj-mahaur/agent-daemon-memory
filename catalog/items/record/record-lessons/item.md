---
name: record-lessons
description: "Use when a status note, recap, handoff or log said something wrong or already stale, or to avoid the usual mistakes in writing down work. Past corrections, each with when it does not apply."
---
# Record-keeping traps

Sixteen starting lessons. Read the rows that match, check Not when, and import them as pending notes for a person to review. Skip any the project already holds.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Writing a liveness check | Green while the process was dead | It read a leftover file | Queried the running process. Check: stop it, see red | Static lint |
| Writing status or logs | Branch tip and ahead count went stale | Next commit changed them | Kept only IDs of merged work. Check: each ID is on the default branch | Throwaway note |
| A log step cannot write | Sync reported blocked; entry lost in a pending file | Target never listed | Listed the path first and said what was found. Check: list it before reporting | Target really missing |
| Moving or renaming | Old path still used | Templates and sync targets untouched | Searched for the old path after the move. Check: no use remains | Path never written down |
| A lasting correction | Lost in a move | Held in an untracked folder | Put it in a tracked file that says what it overrides. Check: the file is tracked | Private on purpose |
| Asked if it is pushed | A second question about leftovers | Answered push state only | Gave clean tree, ahead/behind, commit hash and leftovers. Check: all four are in the reply | One fact wanted |
| Recapping from notes | Recap disagreed with the tree | Notes were older | Believed the tree and named the source. Check: the source is named | No tree exists |
| Writing a handoff | Next session could not start | Written as a report | Rewrote it as the first prompt. Check: paste into a fresh session | Archive copy |
| A planning session | Code got written | No stated boundary | Started and ended at the plan file. Check: diff is docs only | Experiment asked for |
| Closing a session | Committed and pushed unasked | Close treated as ship | Wrote local notes only. Check: the push command was shown, not run | User asked to push |
| Recording checks | Handoff claimed runs that never happened | Intent written as result | Listed only checks run; local apart from hosted. Check: each line has a commit | No checks exist |
| Time pressure | Written protocol skipped | Prose, no checklist | Made one checklist of required steps. Check: it is the single copy | Optional steps |
| Documenting a command | Failed quietly elsewhere | Interpreter name or console encoding | Wrote the form that works. Check: run on a second machine | Trivial portable command |
| A short entry file points to a larger workflow document | Fell out of step with it | It copied that document's structure | Replaced the copy with a link. Check: one copy exists | The larger document is used only by that entry file |
| Reporting a docs audit | Sounded more checked than it was | Own runs and the user's mixed | Listed both separately. Check: both lists are present | User ran everything |
| A second goodbye | Log and handoff written twice | Close not repeatable | Made a rerun write nothing. Check: run it twice | First close failed |
