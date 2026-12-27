---
name: progress-check
description: "Use when you ask where the work stands: what is next or left to do, is it done, a status report or update, or where the work was left off. Reads the files, answers briefly and changes nothing except a file you ask for."
---
# Progress check

A status question wants a number and a next step, not a story. Answering it is read-only, apart from a file the user asks for.

## When to use

- A session starts and the user asks what was done last time or what comes next.
- Mid-task, the user asks what is left, how far along it is, or whether it finished.
- The user wants the remaining work written to a file, or asks what tools and agents were used.

## Not for

- Explaining how something works or why it broke, in plain words.
- Writing the day's work into docs or notes. A status question only reads them.
- A spending audit of billable resources.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | read-only, unless the user asks for the answer in a file |
| roles | none |
| gate | none |
| isolation | none |

1. Read the state now. Trust in this order: working tree and commit log, plan status file, findings or loop-state file, last handoff, notes. Where a lower source disagrees with a higher one, use the higher and say so.
2. Choose the shape from the question. Put the answer in the first words.

| Question | Reply |
|---|---|
| Where are we, what is left | Done, in progress, left: one line each |
| Is it done, how far | `N of M`, current item, time or money used, expected remaining |
| What was last, what today | Last done, next in order, blocked on the user |
| Put what is left in a file | Look for the file first; if it exists, ask before overwriting. Then the same table there, and its path |
| What did you use | Table of skills, tools and agents with counts |

3. At the start of a session, lead with project and folder, and stay within about eight lines. Include anything that changed since the notes were written.
4. Mark each item honestly: "done" means checked. Something written but not run is "written, not verified".
5. Give blockers their own line: what you need from the user, worded so one reply settles it.
6. If money is running, add spent, left and whether anything still bills.
7. End with one recommended next step that a single word can accept.
8. If the user asked for short answers, keep them short for the rest of the session, not only the next reply.

For "where are we", fill this block:

```text
Done: <items checked>
In progress: <current item>
Left: <items, in order>
Blocked on you: <one question, or nothing>
Next: <one step>
```

For a weekly update, keep the same lines, head them with the dates and count only that week under Done.

For a running job, two lines are enough:

```text
7 of 12 done. Rendering item 8. 34 min used, about 25 left.
Blocked on you: pick the empty-state text for part 4.
```

## Stops

- Do not start, fix or rerun anything because of a status question. Wait for the go.
- Asked to write the answer to a file that already exists: stop and ask before overwriting it.
- No state file and no history to read: say what you cannot know. Do not rebuild it from memory of the chat.
- Asked to confirm something that is not true: correct it first, then answer.

## Done means

- Every figure in the reply came from a file or a command read just now.
- The user can tell the next step and what waits on them in one read.
- A stale note found while reading was handed to wrap-up.

## Failure modes

- Answering from memory after a long run or a context reset, when the files say otherwise.
- Narrating the session instead of giving its state.
- Calling unverified work done.
- Redoing checks or work just to answer.

## Project add-on

Empty by default. A project can name its status file, handoff folder and preferred reply language.
