---
name: progress-check
description: "A short factual progress report read from the files and the tree: done, in progress, left, and what is blocked on you. A number, not a story. Typed only."
argument-hint: "[what you want to know about, or a file to save it to]"
disable-model-invocation: true
---
# Progress check: a number, not a story

Question: $ARGUMENTS

Session-close recipes cover the end of the day. This covers the other two moments: the start ("where were we") and the middle ("is it done yet"), which come up many times in a long run.
Read-only: a status request starts no work.

**Use when**

- A session starts and you ask what was done last time or what to do today.
- Mid-task you ask what is left, what is done, or whether it has finished.
- You ask for the remaining work as a file.
- You ask which tools, skills or agents were used.

## Steps

1. **Read the state, do not recall it.** In order of trust: the working tree and the commit log, the plan's status column, the findings or loop-state file, the last handoff, then notes. Where the tree and the notes disagree, the tree wins, and you say that they disagreed.
2. **Pick the reply shape from the question.**

   | You ask | Reply |
   |---|---|
   | "where are we", "what is left" | A three-column table: done, in progress, left. One line each |
   | "is it done?" or "what is the progress" during a run | `N of M`, the current item, time or money used, expected remaining |
   | "what did we do last time", "what is today's work" | Last done, next up (ordered), blocked on you |
   | "write down what is left" | The same table saved where you say; the path in one line |
   | "what did you use" | A small table: skills, tools, agents, with counts |

3. **Lead with the answer.** If the answer is "yes, done", the first word is yes.
4. **Include cost when money is running:** spent, left, and whether anything is still billing.
5. **Flag what is blocked on you** as its own line, so it is not lost in the table.
6. **Do not start work.** Name the next step in one line at most. When this comes up in the middle of a run, answer and carry on with the run.

## Examples

- **During a batch render:** `7 of 12 done, rendering item 8, 34 min used, about 25 min left, 1.90 of 7.15 spent`
- **On a five-part build:** a table with parts 1 and 2 done (commit hashes), part 3 in progress (review round 2, one medium finding open), parts 4 and 5 left. Below it: "Blocked on you: pick the empty-state copy for part 4."

## Defaults

- The file to write to already exists: add a dated section, and overwrite nothing.

## Done means

You got the state in one read, taken from the files, with anything blocked on you called out. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Narrating the session instead of giving the state.
- Answering from memory after a long run or a compaction. Re-read the files.
- Reporting "done" for something written but not verified. Say "written, not verified".
- Re-running every check to answer a status question. Read the state; do not redo the work.
- Asking you the same progress question back.
