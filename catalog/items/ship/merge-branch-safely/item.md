---
name: merge-branch-safely
description: "Use when main or staging has moved on and you must bring those commits into your branch. Keeps uncommitted work and earlier fixes, resolves merge conflicts, tells old failures from new."
argument-hint: "[shared branch]"
---
# Merge a shared branch safely

Bring the shared branch into yours so that nothing uncommitted is lost and old failures are not blamed on the merge.

## When to use

- Your feature branch is far behind the shared branch.
- A merge is half done: conflict markers, or Git says a merge is in progress.

## Not for

- Landing several ready pull requests in order: use merge-train.
- Undoing a merge of the wrong branch, or finding lost work: recover first, do not merge again.
- Pushing the feature branch into the shared one. That is a release action.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| scope | branch |
| roles | none |
| gate | per-action |
| isolation | none |

1. Read the project's branch policy; it wins. Fix the direction: "pull X" while on a feature branch normally means X into the current branch. If unsure, ask.
2. Look at the current branch, the status, any merge already in progress, and the `pull.rebase` setting (a plain pull may rebase). Merge, do not rebase, a branch that is already pushed. Do not switch branches while tests or other agents use this folder.
3. Fetch. If a merge is already in progress, first note the HEAD commit id and copy the files themselves to a new folder: changed, resolved, still conflicted and untracked. Never stash during a merge: it fails on unmerged files or drops the merge state. Then:
   - the remote tip is still the commit being merged: skip steps 4 to 6 and continue at step 7;
   - the remote has moved: run `git merge --abort` only after that copy, then go on with step 4 and reuse the copied resolutions.
4. With no merge in progress, save a way back. Note the HEAD commit id. Copy uncommitted work to a new folder from `mktemp -d` (PowerShell: a new folder under the temp path): a patch of tracked changes plus copies of the untracked files. A list of names is not a copy. Then run `git stash push -u`, so an abort cannot touch that work.
5. Preview without touching anything. Exit status 1 means conflicts, and their paths are listed:

```text
git merge-tree --write-tree --name-only HEAD origin/<shared>
git log --oneline HEAD..origin/<shared>
git diff --name-only origin/<shared>...HEAD
```

   An older Git without `--write-tree`: merge with `--no-commit --no-ff`, list the conflicts, then `git merge --abort`.
6. Merge `origin/<shared>` with `--no-commit`.
7. Resolve each conflict by its type: union, base plus graft, or regenerate. See [conflict strategies](references/conflict-strategies.md). Where the shared branch already has your feature, its version wins; port only protections it lacks, each with a test.
8. Check what Git cannot see, even after a clean merge: [hidden collisions](references/hidden-collisions.md). For files that conflict every time, keep a [conflict surface table](references/conflict-surface.md).
9. Verify: no conflict markers anywhere in the tree, `git diff --check`, dependencies installed from the merged manifest, type check, lint, build, app starts, tests. Try migrations on a copy of the database first.
10. Before blaming the merge, run each failing test on the shared branch and on the noted pre-merge commit, each in a separate worktree with dependencies installed. Fails on either: it is old; report on which side and keep the fix out of the merge commit. Passes on both: the merge broke it; fix before committing.
11. Commit with Git's prepared merge message, adding to it. Let hooks run. If the project asks for permission before commits, stop and ask.
12. Restore the saved work as uncommitted changes. Committing it is a separate step, with files staged by name.
13. Stacked branches: merge the parent before the child.
14. Fetch once more. Stop before pushing and print the push command.

Report the recovery commit id, where the saved work is, each resolved file with its strategy, checks and results, failures that predate the merge and on which side, and what was not verified.

## Stops

- Uncommitted work cannot be copied or stashed.
- A conflict needs a product decision: two behaviors that cannot both hold.
- The remote moved during the merge: copy the resolutions, abort, fetch, redo.
- Pushing: always the user's call.

## Done means

- A recovery commit id and a copy of uncommitted work existed before any merge or abort run here.
- The merge commit holds only the merge.
- Each failure is listed as old, with its side, or as caused by the merge.
- Any recurring conflict or lesson was offered at wrap-up.

## Failure modes

- A hard reset to undo a bad merge also destroys uncommitted work. Before the commit use `git merge --abort`; after an unpushed commit, `git reset --keep` to the recovery id.
- After a push, revert the merge commit with `git revert -m 1`. A later merge then skips those changes until you revert that revert.
- "Theirs" is the incoming branch in a merge and your own commits in a rebase.
- Recorded resolutions (rerere) can replay an old wrong answer without any conflict showing.
- A hosting site's "mergeable" badge can be stale. Trust the local preview.
