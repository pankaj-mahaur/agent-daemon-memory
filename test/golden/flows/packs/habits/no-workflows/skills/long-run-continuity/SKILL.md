---
name: long-run-continuity
description: "For work that spans days, a compaction, a usage-limit pause or a hand-over: keep a small state file so the run resumes exactly where it stopped. Typed only."
argument-hint: "[the long task, or 'resume']"
disable-model-invocation: true
---
# Long-run continuity: never lose the thread

Task: $ARGUMENTS

Long sessions get compacted. A usage limit can cut a part in half, and a delegated agent can run out of quota mid-task. The transcript is not a reliable memory across any of these. A small state file is.

**Use when**

- A multi-part build, an unattended run, or any task expected to outlive the current context.
- Right after a compaction, a usage-limit reset, or a "continue" at the start of a new day.
- Before handing a half-finished task to another agent or runtime.

## Steps

1. **Create the state file at the start,** next to the plan. It holds: the goal, the stop condition, the parts with their status, what is in progress **right now**, the last check result, decisions made, fences you stated, and the exact next action.
2. **Update it at every boundary:** after each part, before any long command, before stopping for any reason. One line per event. The file must be true even if the session dies in the next second.
3. **Write "in progress" before starting a part, not after.** A part cut in half must be findable as half done, with what was already changed.
4. **On any resume, read before acting:**
   - the state file
   - the working tree status and the last commits, because the tree may hold half a part
   - whether anything is still running (servers, background agents, paid machines)
   - then say in two lines where things stand and what you will do next, and do it.
5. **After a compaction,** treat your memory of details as unverified. Re-read the plan part and the files you are about to change.
6. **After a usage-limit pause,** do not restart the part from scratch. Finish from the recorded point and re-run its check from the top.
7. **When a delegated agent stops on quota or error:** record what it finished, verify that much, then do the rest here and say so. Do not silently switch to a paid tool or a costlier model.
8. **Unattended runs** need a checkable stop condition, a budget, and fences: git writes, deploys, deletion and spend only as far as your request names them. Keep working inside the fences; a step outside them is written down as not done, with its command, and the run goes on to the next part.
9. **Report progress as a number:** part N of M, the current item, what is left.
10. **At the end,** the state file's last entry says why the run stopped: done, budget, or nothing left that can be done inside the fences.

## Examples

- **"I hit my usage limit, please continue."** Read the state file: part 5 of 9, "in progress: tests written, implementation half done in the sync module". Check the tree: that file is modified and the tests fail as expected. Say so in two lines and finish part 5.
- **You step away.** Write the stop condition and the fences into the state file. While you are away, work part by part and update the file. When you return: "9 of 9 done, part 8 built with the existing auth flow (assumption), nothing pushed".

## Defaults

- A fence is reached: write the step down as not done and take the next part that doesn't need it. End only when no such part is left.
- A decision is open: take the choice that is easiest to undo and log it as an assumption.
- The tree disagrees with the state file: the tree wins; correct the file and go on.

## Done means

The state file's last line says why the run stopped, and a fresh session could continue from the file and the tree alone. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Trusting the conversation summary after a compaction.
- Restarting a half-done part and duplicating its changes.
- A state file written only at the end.
- Answering "continue" with a recap instead of work.
- Crossing a fence because you are away, or stopping the whole run at the first one.
