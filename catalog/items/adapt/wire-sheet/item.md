---
name: wire-sheet
description: "Use when hooks, checks or jobs must be connected to a project and the user will run the commands: one row per connection with its state now, the command and the undo."
---
# Loop wiring sheet

One row for each connection of the loop. The sheet is a plan: the commands in it are for the user to run, not the agent. It installs as a new file at `docs/templates/wire-sheet.md` and never replaces an existing one.

Rules for filling it:

- Read the current state from the live file or tool, not from memory or notes.
- One command per row. A second command is a second row.
- Write the undo before you hand over the command. No undo known: write "none" and why, and put that row last.
- "Copy the file first" is part of the undo for any command that edits an existing file. Name the copy.
- A row that is already connected stays, with "nothing to run", so no one wires it twice.
- No secrets in a command. Name the variable that holds one.

## Fill in

- {loop name}: what the loop is for, in a few words
- {date}: the day the current states were read
- {step}: the connection, as "from what to what", such as commit to lint
- {current state}: connected, partly or missing, and how you saw it
- {command}: the exact command for the user to run, with where to run it
- {undo}: the command or action that restores the earlier state
- {check}: how the user sees that the row now works, including one case that should fail
- {stop sign}: the output that means stop and report before the next row

## Skeleton

```markdown
# Wiring sheet: {loop name}
State read on: {date}
## Connections
| # | Step | Current state | Command you run | Undo |
|---|---|---|---|---|
| 1 | {step} | {current state} | {command} | {undo} |
## After row 1
Check: {check}
Stop if: {stop sign}
```

Add one "After row" block for each row, with that row's number. A command or undo that contains a pipe would break the table: write "see below" in the cell and put it in a code block in that row's block.

Order rows so that each can be checked alone. Put rows that only read or report before rows that block work, such as a gate on commit.
