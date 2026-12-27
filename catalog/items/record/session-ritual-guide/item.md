---
name: session-ritual-guide
description: "Use when you design or repair how agent sessions are opened, closed, taken past a milestone or across a context reset. Four checklists and the failure modes to design out."
---

# Session ritual guide

Read when: you are deciding how sessions with an AI agent are opened, closed, taken past a milestone or across a context reset, or a routine keeps failing.

Write each routine as lines that can be ticked, not as advice.

## Open

- [ ] Answer "where are we" from files, not memory: last log, handoff, backlog, repository state, open pull requests.
- [ ] Where log and backlog disagree, the newer wins. Where either disagrees with the repository, the repository wins and the record is corrected.
- [ ] First line: project, directory, branch. Halt if the request does not belong there.
- [ ] Report done, pending and blocked in a few lines; name one next step.
- [ ] Start nothing: no edits and no state-changing commands until the user picks.

## Close

A close is a chain of steps, and one request runs all of it.

- [ ] Record what was done, what was checked and what was not.
- [ ] Update docs to what shipped.
- [ ] Record lessons; send a new skill through your skill-writing route.
- [ ] Write the session log.
- [ ] Write a handoff that can be pasted as the next session's first prompt, with file paths.
- [ ] If work continues, note plan and progress in a file.
- [ ] Print the commit and push commands; run them only on the user's word.
- [ ] List each close step with its result.

A cost or time line is optional. Running close twice updates the same entry and adds no second one. Take facts from files: after a context reset, memory of the session is gone.

## Milestone

A larger close.

- [ ] Confirm the milestone's written end condition is met.
- [ ] Review the whole change, not only the last part.
- [ ] Update docs and changelog; record decisions.
- [ ] Clean up branches and worktrees on approval.
- [ ] Hand over with the next milestone named.

## Phase boundary

- [ ] Finish or park the current step.
- [ ] Write what the next phase needs: goal, decisions, state, open questions, files.
- [ ] Compact the context, or start a fresh session from that note.
- [ ] Have the new context restate the goal before it edits.

## Failure modes to design out

| Failure | Design it out |
|---|---|
| the routine must be requested every time | fixed trigger words, or a hook that offers it |
| docs describe intent | write them from the diff and test results; mark unbuilt things as planned |
| status answer too long | a fixed short shape, detail on request |
| stale log gives wrong status | check it against the repository on open |
| session ran in the wrong folder | folder and branch on the first line |
| worktrees forgotten | list them at close and milestone |
| unattended run passes a hard stop | written stop conditions checked before each new part; destructive and outward steps wait |
| push state asked again and again | every close and status names branch, committed, pushed, pull request |
| close reported done, a step never ran | the step-by-step result list |
| open routine drifts into doing the work | the "start nothing" line |
