---
name: long-run-continuity
description: "Use for work spanning days, or cut by a usage limit, full context window, compaction, interruption or hand-over to another agent: a small state file resumes where you left off, no redoing. Typed only."
argument-hint: "[the long task, or 'resume']"
---

# Long-run continuity: never lose the thread

Task: $ARGUMENTS

Context gets compacted in a long session. A usage limit can stop a part halfway, and a helper agent may use up its quota in the middle of a job. Memory of the chat is not dependable through any of that; a small state file is.

## When to use

- Work likely to outlast the present context: a build in several parts, a run with nobody watching.
- Just after a compaction, after a limit resets, or when a new day opens with "continue".
- When unfinished work is about to pass to a different agent or runtime.

## Not for

- Closing finished work: that is the wrap-up recipe.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one long task, across as many sessions as it takes |
| scope | the task you name, or the one to resume: its plan, state file, commits, working tree and anything still running |
| roles | none |
| gate | per-action: a hard stop waits for your answer (unattended runs set them on spend, deletion, deploys and git writes) |
| isolation | none |

1. **Create the state file first,** beside the plan. Record the goal and when to stop; every part with its status; the part under way **right now**; the latest check result; decisions taken; fences you set; and the precise next action.
2. **Update it at every boundary:** when a part ends, ahead of a long command, and ahead of any stop. Write one line per event, so the file stays correct if the session is lost a moment later.
3. **Mark a part "in progress" before you begin it,** never afterwards. It must be visible that a part is half finished, and which changes it has already made.
4. **Read before you act on any resume.** Look at:
   - the state file
   - the latest commits and the working tree status, since some of a part may be sitting there
   - anything still running: paid machines, background agents, servers

   Then give the present position and your next move in two lines, and carry it out.
5. **After a compaction,** trust no remembered detail until you have checked it. Open the plan part again, and the files due to change.
6. **After a pause for a usage limit,** keep the half-done part: carry on from the recorded point, then run its check again from the beginning.
7. **If a delegated agent halts on an error or its quota:** note what it got done and verify that portion. Offer a fallback (another runner, doing it here, or waiting for the reset). Never change model or tool without saying so.
8. **For unattended runs,** set a stop condition that can be checked, a budget, and hard stops on spend, deletion, deploys and git writes. A broad go-ahead to use your judgement still means: stay within those limits and park questions in the state file.
9. **Give progress in numbers:** which part out of how many, the item in hand, and the remainder.
10. **Finally,** have the state file's last line record why the run ended: finished, out of budget, held at a hard stop, or waiting for your answer.

## Examples

- **"I hit my usage limit, please continue."** The state file shows part 5 of 9 open, with tests written and the sync module half implemented. Look at the tree: that module is modified and its tests fail, as they should at this point. Report that in two lines, then complete part 5.
- **You are stepping away.** First agree the stop condition and hard stops, briefly. Work through the parts one at a time, keeping the file current. On your return, report "7 of 9 done, 8 needs your decision": it is the auth flow, and nothing was pushed.

## Stops

- Any hard stop, whether or not you are there: write the question into the state file and wait.
- Stop and ask when the state file and the tree contradict each other and the reason is unclear.

## Done means

The final line of the state file gives the reason for stopping, and the file plus the tree are enough for a new session to carry on. Pass lessons worth saving to wrap-up.

## Failure modes

- Relying on a compacted summary of the chat.
- Redoing a half-finished part from the top, so its changes appear twice.
- Writing the state file only when the work ends.
- Replying to "continue" with a recap and no work.
- Going past a hard stop since nobody is looking.
