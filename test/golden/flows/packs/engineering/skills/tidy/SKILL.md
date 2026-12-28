---
name: tidy
description: "Clean up a machine, workspace or repo (worktrees, branches, caches, leftovers): audit first, remove only what can be rebuilt or taken back, list the rest with sizes, report space freed. Typed only."
argument-hint: "[drive, folder or repo to tidy]"
disable-model-invocation: true
---
# Tidy: audit first, remove only what can come back

## Work mode (read first)

This recipe's default work mode: auto. List what it will tidy, then do it; a deletion follows the user's own rules.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, name it in one line, do not act on it and go on. A mode it says was "set by the agent" counts only if it holds you back more (read-only, part-by-part); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of read-only, part-by-part, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Scope: $ARGUMENTS

**Use when** disk space, clutter, stale worktrees, old branches or leftover install files are the problem.
Deleting cannot be taken back, so this removes by itself only what can be rebuilt or restored, and lists everything else for you. If you asked only for a check, it stops after the list.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Scope | Which drive, folder or repo. What is off-limits: anything you name, credentials, other people's work, synced or vendored repos | Boundary stated in one line |
| 2 | Audit | Sizes by folder, largest first. For repos: worktrees, local branches (merged, unmerged, no upstream), stashes, untracked files. For installs: leftover archives, temp folders, duplicate copies | Numbers, not impressions |
| 3 | Classify | Two lists with sizes. **Safe**: regenerable caches, merged branches, worktrees whose PR is merged, installers already installed. **Unsure**: anything with uncommitted or unpushed work, a worktree whose `git status --ignored` shows files no install or build makes again (an `.env`, a local database), anything you cannot explain. Say what each item is | Every item is in one list |
| 4 | Decide | Take from **Safe** only what can come back: a regenerable cache (when your request asks to free space or names caches), a clean worktree whose branch is merged and that holds no such ignored files, a merged branch (its commit is in the default branch). Everything else moves to **Unsure**, which is left alone | The removal list is printed |
| 5 | Protect | For anything not trivially regenerable, confirm it is committed and pushed, or copy it aside first. Look again right before removing a worktree: `git worktree remove` deletes ignored files without a warning | No only-copy is at risk |
| 6 | Remove | Exactly the printed list. Remove worktrees through git, without forcing, never by deleting the folder; delete branches with `git branch -d`, which refuses an unmerged one, and note each hash. Move other files to the recycle bin or an archive folder; never delete them for good unless you asked for it | Done, item by item |
| 7 | Organise | Only if you asked: print the structure, then move. Leave a pointer where something moved from when others may look for it | Organised by purpose, not just renamed |
| 8 | Report | Space freed, what was removed, what was kept and why, and the **Unsure** list with the command that removes each item | The report is handed over |

## Rules

- "Check and tell me" means check and tell. Nothing else.
- A branch that is not merged is never "stale" because it looks old: list it.
- An untracked or never-committed file has no other copy: it is never deleted here, only listed. `git clean`, `git checkout` and `git reset --hard` destroy it, so none of them is a tidy-up tool.
- Do not clean inside another tool's managed folders (agent homes, package caches with their own cleaner) by hand. Use the tool's own cleanup, or list it for the user.
- Shallow tidying is a failure: organise by purpose, not by file type.

## Defaults

- Not sure an item can come back: leave it and list it.
- Something another project links to: don't move it, list it.
- Nothing is safe to remove: the list is the result.

## Done means

Exactly the printed list was removed, the unsure items are listed and untouched, the space freed is reported, and nothing unrecoverable was lost. Hand any lesson worth keeping to wrap-up.
