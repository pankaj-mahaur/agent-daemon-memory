---
name: bearings
description: "Get your bearings in a session: a short recap at the start, a where-are-we table in the middle, a clean close at the end. Reads the tree and the notes, starts nothing. Typed only."
argument-hint: "[open | status | close]"
disable-model-invocation: true
---
# Bearings: recap at the start, status in the middle, a clean close

Entry point: $ARGUMENTS

Pick the entry by what you said. Read-only throughout: this recipe reports, it never starts work and never commits or pushes.

## Open: "where did we leave off", "what's next today"

| # | Do | Source |
|---|---|---|
| 1 | Read the last handoff and the project's status notes | The latest handoff file, the status or progress file, today's and yesterday's notes if the project keeps them |
| 2 | Check the live state against them | Branch, working tree status, the last few commits. **Trust the tree over the notes** |
| 3 | Reply in eight lines at most | Project and folder first, then: last done, in progress, next up (ordered), blocked on you, and anything that changed since the notes |
| 4 | Name one next step | One recommended item. When your words already ask to go on, start it; otherwise the recap is the answer |

## Status: "where are we", "what is left", "is it done?"

| Ask | Reply |
|---|---|
| "where are we" | Done, in progress and left, as a short table. No narrative |
| "is it done?" during a long run | `N of M`, the current item, time or money used, expected remaining |
| "write down what is left" | The same table, saved where you say |
| "what did you use" | Skills, tools and agents used this session, as a small table |

Answer from the state files and the working tree, not from memory of the conversation.

## Close: "done for today", "pack up", "bye"

| # | Do |
|---|---|
| 1 | State of the tree: committed, uncommitted, pushed or not |
| 2 | Anything still running or billing: dev servers, background agents, rented machines |
| 3 | Write the handoff: goal, done, decisions and why, the exact next step, and what is blocked |
| 4 | Harvest lessons: a correction you made, a gotcha, a procedure done twice. List them; the memory plugin saves what you typed |
| 5 | Reply in four lines: what changed, what is verified, what is left, what is running |

## Rules

- Closing does not commit or push. It reports the state and gives a commit message.
- Do not write long logs or new skills for a session that did trivial work.
- A recap that disagrees with the working tree is wrong. Say which one you believed.

## Defaults

- A handoff or status file already exists: add a dated section on top, and overwrite nothing.
- The project keeps no handoff file: put the handoff in the reply.

## Done means

**Open:** you know the next step in one read. **Status:** you got a number, not a story. **Close:** tomorrow's session can start from the files alone, and nothing is left running. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A confident recap built from the previous conversation instead of the tree.
- Starting the next item because the recap named it.
- A long close-out for a session that changed nothing.
