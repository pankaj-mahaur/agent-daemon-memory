---
name: handoff-notes
description: "Use when a fresh session or chat, another agent or a person must continue your work without a new explanation: next step, decisions, what failed, how to verify."
---
# Handoff file

The reader has none of this conversation. With only this file they must be able to say the goal, the next step and what not to touch. Point to plans, records, issues and commits; paste no diffs or whole files.

## Not for

- Deciding when to hand over and doing it. Use <<item:phase-handoff>>.

## Fill in

Find where the project keeps handoffs first and follow it. Use a new time-stamped name with no colons, so nothing is overwritten. Keep it out of version control unless the project commits these. No secrets or personal data.

- {task}, {date}, {from}, {for}, {branch}, {short commit}, {tree}: clean, or the uncommitted files.
- {goal and status}: two lines. Start with what the next session is for, if you know.
- {open first}: one file.
- {done}: with paths or commit hashes.
- {next steps}: ordered. Step one can start at once, names the command or file and a good result, and stays short enough to read at a glance.
- {decisions}: each with why.
- {dead ends}: what was tried and why it failed, options declined, limits the user set.
- {questions}: who answers, and what you assumed meanwhile.
- {files}: path and a few words each.
- {next skills}: one to three, each tied to a step.
- {verify}: one command, expected result, date, and anything claimed but not observed.

## Skeleton

```markdown
# Handoff: {task}
{date} | from {from} to {for} | {branch} at {short commit} | {tree}
Possibly stale if the branch has newer commits than this.

## Goal and status
{goal and status}
## Open first
{open first}
## Done
{done}
## Next steps
{next steps}
## Decisions
{decisions}
## Dead ends and do not
{dead ends}
## Open questions
{questions}
## Files touched
{files}
## Next skills
{next skills}
## Verify
{verify}
```

Give every "it" a name. "Continue the work" and "several files changed" are not entries; write the command and the paths.

If a memory tool stores handoffs, put the same content into whatever fields it offers. Such notes are often cut short, so lead with what blocks the next step, then the decisions and dead ends, and leave out what the tool already records. Do not record the same thing twice: when the stored note is enough, skip the file.
