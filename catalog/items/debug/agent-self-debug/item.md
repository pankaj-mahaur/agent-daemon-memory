---
name: agent-self-debug
description: "Use when an agent run stops progressing: repeated calls, burning tokens, drifting goal or stale picture of files. Freezes evidence, names the pattern and makes one reversible move."
---
# Agent self debug

A discipline for your own run when it stalls. It repairs nothing by itself: you capture what happened, find the pattern, change one thing that changes what you can observe, and report.

## When to use

- The same call or command repeats, or a turn or call limit is hit.
- Tokens go out and no new information comes back.
- The goal has drifted, or answers get worse as context grows.
- What you believe about files, branch, directory or services does not match reality.
- A fix is in place and the same test still fails.

## Not for

- An ordinary defect in the code you are working on: use <<item:debug-triage>>.
- A host fault such as a missing login.
- Checking a finished change.

## Steps

1. Capture before any retry: the goal in one sentence, the exact error, the last three to five meaningful calls, the last step that worked, the repeated pattern, context pressure such as huge logs or repeated plans, and assumptions not yet checked.
2. Name the pattern, starting from what you can verify fastest.
   - Your picture may be stale (a file is missing, a diff looks old): print the current directory, branch and status, and read the file again.
   - Something you call is not answering (refusal, timeout, quota): probe it once on its own, and count how often and how closely you have been calling it.
   - You are going round (an identical call, or a fix that leaves the failure unchanged): compare the last outputs. If nothing differs, your explanation is wrong or the loop has no stopping rule; run the smallest failing case alone and reason from its output.
   - Your notes are swamped (plans restated, bulky logs, weaker answers): write down only the goal, what is in the way and what you have proved, and continue from that.
3. Before acting, write what you now think is wrong and one observation that would prove you mistaken. Check that the work you would resume still serves what the user asked for.
4. Make one move, small and easy to undo, chosen by what you lack. If two explanations fit, look where they would give different results. If your facts are old, get them again from the source. If too much is in play, cut down to a single input you can run alone. Say beforehand what result would count as progress.
5. Retry only with a plan that the check supports.
6. Tell the user where things stand, in plain sentences: whether you are unstuck, partly unstuck or blocked; what you think went wrong and what you saw that supports it; what you changed; and what is still open, including any chance that the spending resumes. You may add one habit that would prevent a repeat, for the user to decide on.

## Stops

- Three failed attempts of the same kind before you opened this: stop repeating and start at step 1. If a recovery move made here also fails and no new check is left, stop and report blocked to the user.
- The next action is risky or hard to undo: hand it to the user.
- The block is outside your reach, such as access or an external service: say so.

## Done means

- The user can tell from your message what went wrong, what you did and what shows it.
- The next call differs in substance from the failed one.

## Failure modes

- Retrying the same action in different words. This burns the most.
- Skipping the capture, so later attempts bury the evidence.
- Claiming a reset, a settings change or a repair that no tool call made.
- Ending with "fixed" and nothing to show for it.
