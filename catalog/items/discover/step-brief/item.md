---
name: step-brief
description: "Use when one step of a plan is handed to someone else or a fresh agent with no context: a fill-in form for the files it owns, tasks, check commands, undo and proof of done."
---
# Step brief

A brief for one piece of a plan, complete enough for someone who has none of your context. It installs as a new file at `docs/templates/step-brief.md` and never replaces an existing one. Skip it for work that fits in one change or a couple of tool calls.

## Fill in

- {goal}: what this step achieves and why
- {existing}: what is already there, by repository-relative name, including what earlier steps left
- {owned}: files this step may change
- {off limits}: files it must not touch
- {tasks}: numbered actions
- {checks}: commands, each with its expected result
- {invariants}: what must still hold afterwards, such as existing tests passing
- {exit}: the conditions that close the step
- {rollback}: how to undo it
- {depends on}: steps that must finish first
- {parallel with}: steps that may run at the same time
- {tier}: how capable a model the step needs; open design choices need more than routine building

Before you hand it over:

- Reread it with only this page in front of you, and replace each pointer to a conversation with the fact itself.
- Give each task a command that would fail if the task were left undone, not just a claim that tests pass.
- A reviewer can take in the step as a single change. If not, split it.
- Steps marked as parallel neither wait on each other nor write to the same files, shared and generated files included.
- When the plan changes after briefs are written, note what changed and why.

## Skeleton

```markdown
## Step: {goal}
Model tier: {tier}
Depends on: {depends on}
May run in parallel with: {parallel with}

### Already there
{existing}

### Files
Owned: {owned}
Off limits: {off limits}

### Tasks
{tasks}

### Checks
{checks}
Must still hold: {invariants}

### Exit criteria
{exit}

### Rollback
{rollback}
```
