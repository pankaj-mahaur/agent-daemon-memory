---
name: wrap-up
description: "Close a piece of work properly: docs updated to what shipped, lessons proposed, a commit on your cue, a short recap and a handoff so tomorrow starts cold. Typed only."
argument-hint: "[what you are wrapping up]"
disable-model-invocation: true
---
# Wrap-up: close the work so nobody has to ask

Wrapping up: $ARGUMENTS

**Use when** a task or a day's work is ending. The point is that you should not have to ask for each of these steps.
For the other session moments (recap at the start, a status in the middle) use the `bearings` recipe.
Nothing is committed or pushed until you say so.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | State | What changed this session: files, commits, what is uncommitted, what is still running or billing | A factual list |
| 2 | Docs | Bring the project's own docs to **what shipped**, not what was intended. Only the docs the change made stale | Each touched doc matches the code |
| 3 | Lessons | A correction you made, a gotcha, a procedure done twice. Propose each one for review; save nothing yourself | Proposals listed; kept only on your ok |
| 4 | Final look | If code changed and no review ran, a review of the diff: report only what you observed | A verdict |
| 5 | Commit | Stage files by name and commit **on your cue**. Say what is in the commit | The tree state is stated |
| 6 | Recap | At most five bullets: what changed, what is verified, what is left. On request: one time-tracking line, or a plain message for someone senior | Handed over |
| 7 | Handoff | If work continues: the goal, what is done, decisions and why, the exact next step, what is blocked | Tomorrow can start from the files alone |

To publish, print the line for you to run. Never run it:

```print
git push -u origin <branch>
```

## Rules

- Docs describe what exists. A sentence about something not built is a bug in the doc.
- No new doc files unless you ask. Update the ones the project already has.
- A session that did trivial work gets a two-line recap and nothing else.
- Stop dev servers and tunnels you started, or say they are still up and on which port.
- Deleted code or files are named in the recap with the reason.

## Stop and ask

- Before writing a new skill or doc file.
- Before a commit.

## Done means

Docs match the code, lessons are proposed or consciously dropped, the tree state is stated, and a new session tomorrow can start from the handoff alone. Lessons worth keeping leave through this wrap-up.

## Failure modes

- A changelog line for work that was not shipped.
- A long close-out for a trivial session.
- Leaving a server or tunnel running without saying so.
