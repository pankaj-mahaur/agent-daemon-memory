---
name: merge-train
description: "Use when several ready pull requests must land in the right order. Orders them, predicts conflicts and reads CI after each merge, stopping on red; you merge."
argument-hint: "[pull request numbers]"
---
# Merge train

Land ready pull requests one at a time, read CI after each, and stop on the first red. You run every merge; the agent prepares and prints.

## When to use

- Several pull requests are ready and touch related code.
- A stack of branches has to land.

## Not for

- Bringing the shared branch into one feature branch: use merge-branch-safely.
- Getting a single pull request to pass its checks.
- Committing and shipping one change.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| scope | the listed pull requests |
| roles | none |
| gate | plan, per-action |
| isolation | none |

Inputs: the pull requests, the merge method the project uses, and whether a push to the target branch deploys. If it deploys, say so before the first merge. The commands are for GitHub's `gh` tool; other hosts have equivalents. If the host offers a merge queue, prefer it.

1. Read live state for each one, then read its full diff before calling it ready:

```text
gh pr view <number> --json baseRefName,headRefName,headRefOid,isDraft,mergeable,reviewDecision,statusCheckRollup
```

2. Leave out, with the reason: draft, unreviewed, superseded or duplicate, and failing checks (say whether the failure looks real or flaky).
3. Find dependencies: declared ones, stacked bases (the base is another pull request's branch) and shared files.
4. Predict conflicts without changing anything, against the target and between requests that share files. To test one on top of another, merge in a throwaway worktree:

```text
git fetch origin
git merge-tree --name-only --write-tree origin/<target> origin/<head>
```

   A request from a fork has no `origin/<head>`. Run `git fetch origin pull/<number>/head` and preview against the commit id in `headRefOid`.

5. Order: parents before children; a schema change or shared contract before the code that needs it; otherwise the small, low-conflict ones first. Note clashes a clean merge hides, such as two migrations with one number.
6. Show the table and get the user's go on the plan. Update this one table through the run:

```text
Order | PR | Depends on | Conflicts with | CI on head | State
```

7. One per turn. Run `git fetch origin` (and fetch a fork's head again), or the preview uses the old target. Re-read state, since the user may have merged something already. Confirm it merges cleanly against the new target head and its checks ran on its current head. Print the merge command for the user:

```text
gh pr merge <number> --squash      (or --merge, or --rebase)
```

8. After the merge, confirm the state reads merged and take the merge commit id. One commit can start several runs, and the list can be empty for a short while. Wait until the expected runs appear and watch every one listed:

```text
gh pr view <number> --json state,mergeCommit
gh run list --commit <merge commit sha>
gh run watch <run id> --exit-status
```

9. Green means every required run succeeded; no runs at all is not green. Then update the table, re-check the next request against the moved target. Updating its branch and pushing needs its own permission. After a stacked parent lands, retarget the child with `gh pr edit <number> --base <target>`; with squash merges, merge the target into the child too, or it shows the parent's commits again.
10. Red: stop. Read the failing log, decide flaky or real, name the merge that brought it, and print the revert command for the user to run if wanted.

## Stops

- The list is empty.
- Any red on the target branch. A second red from the same pull request ends the train; hand it to the user.
- A conflict that needs a product decision.
- Every merge and push: one permission covers one action.

## Done means

- The report lists what landed, what is left and why, and the CI result on the target head.
- No merge was made by the agent.
- Any lesson about order or flaky checks was offered at wrap-up.

## Failure modes

- Green checks that ran on an old base. The combination can still fail, which is why CI is read after every merge.
- A pending or skipped check counted as green.
- Auto-merge or bulk merge switched on: stop-on-red is lost.
- A parent branch deleted before its children were retargeted.
- Judging from titles or from what was true earlier in the session.
