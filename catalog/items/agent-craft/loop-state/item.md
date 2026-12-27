---
name: loop-state
description: "Use when a task repeats until done, such as fix and retest, and progress must live in a file. A loop state template with goal, stop condition, budget, queue and log."
---
# Loop state

One file per loop, saved beside the plan. It installs as a new file at `docs/templates/loop-state.md`; copy it for each run. Fill the contract before the first iteration. Each iteration reads the file first and adds its row before it ends, so nothing depends on what the model remembers.

## Fill in

- {loop name}: what is being repeated
- {goal}: one sentence naming the deliverable, limits, proof of done, docs to update, branch and what stays off limits
- {unit of work}: the single thing one iteration handles, such as one finding or one failing check
- {stop condition}: something a command or a named reviewer can answer yes or no to
- {check command}: what decides it, and what a pass prints
- {iteration cap}, {time cap}, {spend cap}: the first one reached ends the run; 5 iterations and 2 hours if nobody chose
- {extra hard stops}: anything beyond the printed list, or "none"
- {runner}: what starts each iteration, such as the host's loop command, a scheduler, an agent harness or you by hand
- {commit mode}: the git writes allowed, "no commits" unless the person has allowed more, such as local commits on a named branch
- {question spot}: how the person learns that a question is waiting or the run stopped
- {start time}: date and time of iteration 1

## Skeleton

```markdown
# Loop: {loop name}
Read this first. Add one row below before the iteration ends.
## Contract
Goal: {goal}
Unit of work: {unit of work}
Stop when: {stop condition}
Check: {check command}
Budget: {iteration cap} iterations, {time cap}, {spend cap} (first reached)
Stop and ask on: git write beyond commit mode ({commit mode}), deploy, deletion, spending money, the same failure twice,
a passing test that now fails, {extra hard stops}
Runner: {runner} | Started: {start time}
Questions: park below, mark that item blocked, take the next. Tell: {question spot}
## Queue (state: pending, in progress, done, blocked)
| # | Item | State |
|---|---|---|
## Open questions
| # | Question | Blocks item | Answer |
|---|---|---|---|
## Iterations
| # | Time | Did | Check result | Next |
|---|---|---|---|---|
## End
Stopped because: (condition met, budget spent, or which hard stop)
Still open: (items and questions)
Budget used:
```

Two traps cost the most. A stop condition only its author can judge never fires on evidence. And a red check turned green by loosening the test is a hard stop, not progress: write the row as fail.

Before leaving it unattended, read the file after iteration 1. The row must be there, the check command must have run, and no question may be left open. Answer any that is before you leave.
