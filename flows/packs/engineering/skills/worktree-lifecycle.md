---
name: worktree-lifecycle
description: "Use for worktree and branch housekeeping: create a worktree for a task, bring in new main, clean up after a merged PR, or audit which worktrees exist. Create, keep current, remove safely."
---
# Worktree lifecycle: create, keep current, remove

When several branches run at once, often with more than one agent, worktrees pile up and drift. This is the full life of one, from the first command to the cleanup.

## When to use

- Starting a task that should not disturb the main checkout, or that runs beside another agent.
- After the user says a PR is merged.
- When the user asks what worktrees or branches exist, or asks to clean them up.

## Procedure

**Create**
1. Read the state: `git worktree list`, the current branch, whether the default branch is up to date with the remote. Fetch; do not pull into a dirty tree.
2. Create the worktree with a new branch **cut from the remote's default branch** (usually `main`; check, some repos use `master` or `dev`) with `--no-track`, so a plain push can't target the default branch; confirm with `git branch -vv`. Use a sibling folder named for the task. Say the folder, the branch and the base in one line. Neither creating nor removing a clean, merged one needs asking.
3. In the new folder: install dependencies if the project needs them per checkout, and copy the local env file only if the project works that way (never commit it). Use a different dev port if the main checkout is running.

**Keep current**
4. To take in new `main`: fetch, then merge `origin/main` into the feature branch **inside the worktree**. Resolve conflicts there, run the checks, and say which files conflicted and how each was resolved. Do not rebase a branch that is already pushed unless the user asks.
5. One writer per worktree. If another session or agent is using it, do not write there.

**After the merge**
6. Confirm the merge on the remote yourself (the PR state, or that the branch tip is contained in `origin/main`). The user's word plus a check is the standard.
7. In the main checkout: switch to `main` and pull.
8. Before removing, check the worktree for **uncommitted, untracked and ignored files** (`git -C <path> status --ignored --short`) and for unpushed commits. `git worktree remove` deletes ignored files without a warning. Ignored files an install or a build makes again (`node_modules`, build output, caches) don't count. Anything else, such as an `.env`, a local database or notes: keep the worktree and list what is in it.
9. Merged, clean, with no such ignored files, and fully pushed: remove it without asking with `git worktree remove <path>` (never `--force`, never by deleting the folder), then `git branch -d <branch>`, then `git worktree prune`. Say the branch's last hash, so it can be brought back. The remote branch is deleted only if the user says so, and that command is printed for the user to run.

**Audit**
10. For "how many are open": a table with path, branch, last commit date, merged or not, dirty or clean, and safe to remove yes / no / unsure.

## Examples

- **"The PR is merged, switch to main."** Check the PR is merged on the remote; pull `main` in the main checkout; check that the worktree for that branch is clean and fully pushed; remove it; one line: "main at `a1b2c3d`, worktree and local branch removed".
- **Three stale worktrees.** The audit table shows two merged and clean, one with an untracked folder. Asked for a clean-up: remove the two, keep the third and list its untracked files. Asked only what exists: the table is the answer.

## Anti-patterns

- Deleting a worktree folder from the file system. Git keeps a dangling entry and the branch stays locked.
- Removing a worktree with untracked or ignored work in it. That work has no other copy.
- Cutting the new branch from whatever branch happens to be checked out.
- Two agents writing in one worktree.
- Force-removing to get past a "contains modified or untracked files" warning without reading what they are.
