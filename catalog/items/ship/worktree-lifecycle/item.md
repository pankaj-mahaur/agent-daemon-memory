---
name: worktree-lifecycle
description: "Use for git worktrees and branch housekeeping: create one for a task, merge new main into it, remove it and its branch once the PR is merged, or list what is open."
---

# Worktree lifecycle: create, keep current, remove

Parallel branches, and often parallel agents, leave worktrees that multiply and fall behind. These steps cover one worktree from creation to removal.

## When to use

- A new task must leave the main checkout alone, or runs alongside another agent.
- The user reports that a pull request has been merged.
- The user wants to know which worktrees or branches there are, or wants them tidied.

## Not for

- Everyday commit and push habits.
- Undoing a git mistake.
- Splitting one job among several agents and merging their work.

## Steps

**Create**
1. Look first: `git worktree list`, which branch is checked out, and whether the local default branch matches the remote one. Run a fetch, and never pull over uncommitted changes.
2. Add the worktree on a fresh branch **that starts at the default branch on the remote** (often `main`, in some repositories `master` or `dev`, so check). Pass `--no-track` so that a bare push cannot land on the default branch, and check with `git branch -vv`. Put it next to the repository folder, named after the task. Report folder, branch and base in a single line. Go ahead and create without a question; removal is what needs one.
3. Set the new folder up: install packages where each checkout needs its own, and bring the local env file across only if that is how the project runs (it is never committed). When the main checkout has a server running, pick another port.

**Keep current**
4. New commits on `main` come in by fetching and then merging `origin/main` into your feature branch, **working inside the worktree**. Settle conflicts in that folder, run the checks, and report each conflicting file with the way you resolved it. A branch that has been pushed is not rebased unless the user asks for it.
5. A worktree has one writer at a time. Keep your edits out of one that another session or agent holds.

**After the merge**
6. See the merge on the remote with your own eyes: either the pull request's state, or `origin/main` containing the tip of the branch. Being told it was merged is not enough without that look.
7. Go back to the main checkout, switch to `main` and pull.
8. Look inside the worktree for **changes not yet committed, files git does not track** and commits never pushed, and list whatever turns up.
9. With the user's ok, run `git worktree remove <path>` (deleting the directory yourself is wrong), remove the local branch and finish with `git worktree prune`. The remote branch goes only on the user's word, and you print that command for them to run.

**Audit**
10. Asked how many are open, answer with a table: path, branch, date of the last commit, merged or not, clean or dirty, and whether it is safe to remove (yes, no or unsure).

## Examples

- **"The PR is merged, switch to main."** Confirm the merge remotely, pull `main` in the primary folder, say that the branch's worktree holds nothing unsaved or unpushed, and ask before removing it. After removal, one line such as "main at `a1b2c3d`, worktree and local branch removed".
- **Three stale worktrees.** Your table marks two as merged and clean and one as holding an untracked folder. Take away the two once the user agrees; show what is untracked in the third and ask.

## Stops

- Before removing a worktree or a local branch: wait for the user's ok (step 9).
- Uncommitted, untracked or unpushed work found: list it and ask (step 8).
- Another session or agent is using the worktree: do not write there (step 5).

## Done means

For a new worktree, the folder, branch and base are stated. For an update, the checks have run and each conflict is named. For a cleanup, the merge is confirmed on the remote and nothing uncommitted or unpushed was lost. For an audit, the table is complete.

## Failure modes

- A worktree directory removed by hand: git keeps a stale record and the branch remains locked.
- A removal that takes untracked files along; no second copy of them exists.
- A new branch started from whichever branch was checked out at the moment.
- Two agents editing the same folder.
- Using force to get past git's warning about modified or untracked files before reading which ones they are.
