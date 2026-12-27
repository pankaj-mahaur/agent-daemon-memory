---
name: part-completion
description: "Use when a phase, chunk or milestone of a bigger plan is already finished and needs its write-up. Template for what was delivered, evidence, deviations, gaps, release order and next action."
---
# Part completion record

Write it when a part closes and keep it next to the plan. A later session reads this instead of the conversation, so record what exists now, not what was meant to exist. It installs as a new file at `docs/templates/part-completion.md` and never replaces an existing one.

Before saving, compare each line under "Now in place" with the changes this part made: its commits in {commits}, plus any uncommitted edits. Remove a line that nothing there or in the running system supports.

## Fill in

- {plan}: the plan's name
- {part}: the part's number and name
- {date}: day closed, as YYYY-MM-DD
- {branch}: branch holding the work
- {commits}: short hashes, or "uncommitted"
- {state}: local, pushed, merged or deployed; take the furthest one you have seen to be true
- {behaviour}: each thing that works now, and where its code lives
- {planned}: what the plan said
- {actual}: what was done instead
- {reason}: why
- {check}: each test, build or done-when condition, with a count where there is one
- {result}: pass, fail or not run
- {label}: agent-run (run by an agent now), user-confirmed (a person tested and said so), inferred (read from code or logs) or blocked (could not run, with the reason)
- {review}: how many passes, how serious the findings were, which got fixed, which you rejected with your grounds
- {deploy order}: only if this part ships to {deploy target}: migrations go out ahead of the code that needs them, then configuration, then a check on the running system; otherwise "does not ship"
- {limits}: cases it cannot cope with, anything nobody checked, and earlier faults you noticed but did not fix
- {first step}: the first concrete action of the next part, such as a file to open or a command to run

## Skeleton

```markdown
# {plan}: part {part} is closed
On {date}, branch {branch}, at {commits}. Furthest state seen: {state}
## Now in place
- {behaviour}
## Where it left the plan
- Plan said {planned}. Built {actual}, because {reason}.
## Proof
| What was checked | Outcome | How known |
|---|---|---|
| {check} | {result} | {label} |
Reviewed: {review}
## Shipping order
{deploy order}
## Not handled
- {limits}
## Start here next
{first step}
```

If nothing deviated, write "none" under that heading instead of removing it. Never merge the labels into a single "verified": a test that passed in an earlier session and was not run again is inferred.
