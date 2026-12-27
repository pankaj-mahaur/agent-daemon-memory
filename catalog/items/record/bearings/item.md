---
name: bearings
description: "Use for a repo memory refresh: what was done, the plan when you stopped and what is next, a mid-session status table, or a clean close, read from the tree and notes; it starts nothing. Typed only."
argument-hint: "[open | status | close]"
---

# Bearings: recap at the start, status in the middle, a clean close

Entry point: $ARGUMENTS

## When to use

**Use when** a session starts or resumes, you want to know where things stand in the middle of it, or you are done for the day.
Pick the entry by what you said. Read-only throughout: this recipe reports and offers, it never starts work and never commits or pushes.

## Not for

A counted progress report on its own, or closing out the finished work itself: each has its own recipe.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one entry per ask: open (eight lines at most), status (a short table or count) or close (four lines) |
| scope | the working tree, the latest handoff, the status notes, and recent daily notes if the project keeps them |
| roles | none |
| gate | per-action: no work is started, nothing is committed or pushed, and a stop comes before creating or overwriting a handoff or status file that already exists |
| isolation | none |

### Open: "where did we leave off", "what's next today"

| # | Do | Source |
|---|---|---|
| 1 | Read the last handoff and the project's status notes | The latest handoff file, the status or progress file, today's and yesterday's notes if the project keeps them |
| 2 | Check the live state against them | Branch, working tree status, the last few commits. **Trust the tree over the notes** |
| 3 | Reply in eight lines at most | Project and folder first, then: last done, in progress, next up (ordered), blocked on you, and anything that changed since the notes |
| 4 | Offer one next step | One recommended item you can accept in a word. Opening never starts work on its own |

### Status: "where are we", "what is left", "is it done?"

| Ask | Reply |
|---|---|
| "where are we" | Done, in progress and left, as a short table. No narrative |
| "is it done?" during a long run | `N of M`, the current item, time or money used, expected remaining |
| "write down what is left" | The same table, saved where you say |
| "what did you use" | Skills, tools and agents used this session, as a small table |

The state files and the working tree are the source of each answer; memory of the conversation is not.

### Close: "done for today", "pack up", "bye"

| # | Do |
|---|---|
| 1 | Say where the tree stands: what is committed, what is not, and whether it was pushed |
| 2 | Anything still running or billing: dev servers, background agents, rented machines |
| 3 | Write the handoff: goal, done, decisions and why, the exact next step, and what is blocked |
| 4 | Harvest lessons: a correction you made, a gotcha, a procedure done twice. Propose them, save nothing yourself |
| 5 | Reply in four lines: what changed, what is verified, what is left, what is running |

## Rules

- Closing does not commit or push. It reports the state and offers a message.
- Do not write long logs or new skills for a session that did trivial work.
- When a recap and the working tree disagree, the recap is wrong: say which of the two you believed.

## Stops

- Stop and ask before creating or overwriting a handoff or status file that already exists.

## Done means

**Open:** you know the next step in one read. **Status:** you got a number, not a story. **Close:** the files alone are enough for tomorrow's session to start, and nothing stays running. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A confident recap built from the previous conversation instead of the tree.
- Starting the next item because the recap named it.
- A long close-out for a session that changed nothing.
