---
name: tidy
description: "Use for cleaning up a machine, workspace or repo (caches, worktrees, branches, leftovers): list with sizes as safe or unsure, delete only what you approve, report space freed. Typed only."
argument-hint: "[drive, folder or repo to tidy]"
---

# Tidy: audit first, delete only what you approve

## Work mode (read first)

This recipe's default work mode: read-only until the approved list, then auto. Read-only until the user approves a list.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Scope: $ARGUMENTS

## When to use

**Use when** disk space, clutter, stale worktrees, old branches or leftover install files are the problem.
Deleting cannot be taken back, so this stays read-only until you approve a list.

## Not for

Changing the structure of code.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one approved list |
| scope | the named drive, folder or repo, minus what stays untouched |
| roles | none |
| gate | plan (you pick the list), per-action (any deletion, or a move another project links to) |
| isolation | none |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Scope | Name the drive, folder or repo, and what stays untouched: synced or vendored repos, other people's work, credentials and anything you name | The boundary fits in one line |
| 2 | Audit | Measure folders, biggest first. In a repo, list stashes, untracked files, worktrees and local branches (no upstream, unmerged, merged). Around installs, find duplicate copies, temp folders and leftover archives | Figures, not a feeling |
| 3 | Classify | Two lists with sizes. **Safe**: regenerable caches, merged branches, worktrees whose PR is merged, installers already installed. **Unsure**: anything with uncommitted or unpushed work, anything you cannot explain. Say what each item is | You can decide by number |
| 4 | Approve | **You pick.** Nothing is removed before this | An explicit list |
| 5 | Protect | Before removing what cannot be rebuilt with little effort, check that it is pushed as well as committed, or set a copy aside | Nothing that exists only once is in danger |
| 6 | Remove | Exactly the approved items. Remove worktrees through git, never by deleting the folder. Prefer the recycle bin or an archive folder over permanent deletion unless you said otherwise | Done, item by item |
| 7 | Organise | Only if you asked: propose the structure first, then move. Leave a pointer where something moved from when others may look for it | Organised by purpose, not just renamed |
| 8 | Report | Space freed, what was removed, what was kept and why, and what still needs you | The report is handed over |

## Rules

- "Check and tell me" means check and tell. Nothing else.
- A branch that is not merged is never "stale" on your say-so alone.
- An untracked or never-committed file has no other copy. `git clean`, `git checkout` and `git reset --hard` destroy it, so none of them is a tidy-up tool.
- Folders that another tool manages (package caches that have their own cleaner, agent homes) are not cleared by hand: run that tool's cleanup, or put them on the list for the user.

## Stops

- Before any deletion.
- Before moving anything another project links to.

## Done means

You approved a list, exactly that list was removed, the space freed is reported, and nothing unrecoverable was lost. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Tidying shallowly: sorting by file type instead of organising by purpose.
