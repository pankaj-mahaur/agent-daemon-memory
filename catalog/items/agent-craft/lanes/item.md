---
name: lanes
description: "Use when separate parts can be built at the same time: each agent gets its own branch, worktree and owned files, and the results are reviewed and merged one lane at a time."
---
# Parallel lanes: a branch and worktree per agent

Several agents on one repository, each in its own lane, without damaging each other or the user's work.

## When to use

- At least two parts can run at once, touch different files and each is long enough to repay the set-up.
- Another person or tool may be committing to the same repository.

## Not for

- One helper call, a read-only search, or an ordinary single feature. Stay in one session.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | task |
| roles | none |
| gate | plan before spawning; per-action for merge to the default branch and for push |
| isolation | worktree |

1. Test the split. If one part needs another's output, or two parts need the same files, say so and do not split.
2. Plan each lane: name, task, owned paths, forbidden paths, dependencies and the check that proves it done. A shared file gets one owner and is changed before the others start.
3. Show the plan, including worker count, separate branches until reviewed and any extra permission or network access. Wait for a clear yes. That yes covers merging lanes into the integration branch, not merging to `{default branch}` or pushing.
4. Create one branch and worktree per lane, plus one for integration, all from the same base on `{default branch}`. Keep names to letters, digits, dot, dash and underscore. Pass task text as data, never pasted into a shell command.
5. Agree one directory outside all worktrees for lane files, put its full paths in each brief, and do not commit them. Give each lane a task file (task, owned and forbidden paths, allowed git commands, check), a status file (state, done, blocked) and a handoff file (result, files changed, open items). Uncommitted inputs such as a draft plan do not appear in a new worktree: copy them in and check they are there.
6. Limit git. A worktree separates files, not the repository: stash, config and ref changes reach every worktree. Subagents sharing a checkout run no git write command. No lane undoes work with a path checkout or a stash; it restores from its own backup or patch.
7. Do not assume you alone own git. Read status and log before every git action, and stage only files you changed.
8. Start the lanes and poll the status files without waiting on any one of them. Report a failed or stalled lane with its reason before retrying. Changing account, model or permission level to get past a limit needs the user's explicit OK first.
9. Integrate one lane at a time: read its log and diff, have an agent that did not write it review it, merge into the integration worktree, run `{test command}`, then take the next. A lane's own report of success is not evidence.
10. Run the full verification on the integrated result. Merge to `{default branch}` or push only on the user's explicit OK.
11. Have each lane write down lessons, documentation gaps with file and line, uncommitted files, unpushed commits and temporary folders. File these, close the sessions, then remove the worktrees. Ask before removing anything unmerged.

About five or six sessions at once is a practical ceiling; each is a full session with its own token cost. A worker running with permission checks off can do anything the user can: use it only for tasks the user would run themselves, and say so in the plan.

## Stops

- Two lanes turn out to need the same file: pause one and reassign.
- A lane needs a permission the plan did not name.
- Work seems to have vanished: check the stash list and other sessions before rewriting anything.

## Done means

- Every lane is merged and verified, or reported as unmerged with its reason.
- No worktree or branch with unmerged work was removed without a yes.
- Lane lessons are offered at wrap-up.

## Failure modes

- Path fences with unrestricted git: one lane's stash takes another's changes.
- Temporary test folders deleted while another lane's suite is still running.
- On a checkout that converts line endings, a file shows as modified with an empty diff. Check the diff before treating it as a lane's change.
