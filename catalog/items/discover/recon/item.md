---
name: recon
description: "Use when you should read the code first, before editing: find the file to change or an existing helper, check whether tests pass. Also explains one module."
argument-hint: "[the change, or a module to map]"
---
# Look at the code before you change it

Spend a few minutes looking, without writing, so your proposal fits the repository as it is today. The usual cost of skipping this is a second copy of a function that was already written.

## When to use

- The code you are about to touch is new to you, or has probably moved since you last opened it.
- Someone asks which place a new behaviour belongs in, or whether the project is healthy before edits begin.
- Someone wants one folder or module explained from above (map mode).

## Not for

- A question whose answer lives outside the repository. Use <<item:research>>.
- A guided tour through the code, file by file.
- Learning an unfamiliar repository from end to end. Use <<item:study>>.
- What changed since you were last on the project. Use <<item:catch-up>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | brief |
| roles | none |
| gate | none |
| isolation | none |

Passing a module name selects map mode. With a change to make, or nothing, run the change check.

### Change check

1. Open the agent or contributor instructions of the project first, and do what they ask for ahead of an edit.
2. Look at the present, not at your notes: `git status`, `git branch --show-current`, `git log --oneline -5`. Also check whether someone already has the dev server up.
3. Locate by searching (symbol, route, visible label, error text). Then open the files you expect to edit and whatever calls them one level up, and stop there.
4. Before designing anything, search once more for an existing version of it under other names. Copy the naming and placement of the closest similar feature.
5. Record a baseline: run {test command} plus the project's lint, type and build checks. Skip and name any that rewrite files (auto-fix, snapshot update) or reach a live system.
6. Reply in chat with these five lines and write no file:

```text
Edit: <paths>
Already there: <what to build on>
Before my change: <green, or the failing names>
Still unknown: <what needs outside reading or an experiment, or nothing>
Odd: <unexpected repository state, or nothing>
```

### Map mode

Talk in the terms the product uses (take them from a glossary or project map when one exists), one level higher than functions. Cover six points, in chat unless a file is requested:

1. Purpose: one sentence.
2. Incoming: each user of the module and why it needs it.
3. Outgoing: each direct dependency and what it is used for.
4. Layer: screen, service, runtime, command line or similar.
5. Boundary: the interface other code is meant to go through.
6. Traps: behaviour you would not guess from any single file.

A path earns a place in the answer only with a reason beside it.

## Stops

- There are uncommitted changes you did not make, or a server you did not start: report them and wait. Leave them exactly as they are.
- Several searches find nothing: show what you searched for and ask where to look.
- A baseline command could write to real data or a deployed service: leave it unrun.

## Done means

- You can name the paths to edit and the command that will show the edit works. Without both, keep looking.
- In map mode, each of the six points has an answer or says unknown.
- The working tree is as you found it.
- Anything surprising that will matter again was passed to wrap-up.

## Failure modes

- Opening file after file for comfort once the edit point is already known.
- Believing a summary from an earlier session when the tree says otherwise.
- No baseline, so an old red test gets blamed on the new change and costs an hour.

## Project add-on

Empty by default. A project can list its map or glossary file, its baseline commands and anything to do before an edit.
