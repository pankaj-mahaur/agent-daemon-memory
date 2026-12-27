---
name: fresh-eyes-review
description: "Use when a pull request from a teammate or agent needs a second opinion: review it cold, run it yourself in a spare worktree, break one guard, and say whether it can merge."
---
# Fresh eyes review

Review what was built, not what the builder says was built. You did not write it, and you do not fix it.

## When to use

- A pull request or branch from another person or agent is waiting for a verdict.

## Not for

- Signing off your own task diff. You are not fresh.
- A broad audit of a whole feature or codebase.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one change |
| scope | branch |
| roles | none |
| gate | review, per-action |
| isolation | worktree |

1. Record the head commit, the base branch and the stated scope and done-when.
2. Running the change executes its code, install scripts included. For an untrusted builder, read only, or run in a sandbox without credentials.
3. Check the head out in a spare detached worktree outside the repository. Leave the main checkout on its branch.

```text
git fetch origin <base> <branch>
git worktree add --detach ../review-copy <head-sha>
git diff origin/<base>...<head-sha> --stat
```

A pull request from a fork has no branch on `origin`: fetch its pull ref instead of `<branch>` (on GitHub, `pull/<number>/head`).

4. Read the whole diff before the builder's description. List files outside the scope.

```text
git diff origin/<base>...<head-sha>
```

5. Then check the description: every file, function, test and number it cites must exist and say what is claimed.
6. Install and run the project's checks here yourself. Do not reuse the builder's output.
7. Make one mutation of your own. Pick the guard whose failure would hurt most (permission check, limit, condition), break it in this copy, and run the tests. A named test must fail. If all pass, that is a finding. Restore it and confirm the worktree is clean.
8. Look for what the diff does not show: other callers of a changed signature, shared lists, migrations, a new setting missing from deploy.
9. Report a verdict (approve, changes needed, or blocked), findings by severity with file and line, and three lists: Run, Inferred, Blocked. State the head commit reviewed.
10. Remove the spare worktree.

## Stops

- The head moved during review: review the new commits before giving a verdict.
- Checks need live credentials or live data: mark them Blocked.
- Do not push to the builder's branch or merge. A merge happens only when the user says so, pinned to the reviewed commit.

## Done means

The verdict names one commit, one mutation and its result, and everything not executed. Hand lessons to wrap-up.

## Failure modes

- Tests pass in the spare worktree because it resolves packages or build output from the main checkout. Keep it outside the repository and install in it.
- Repeating the mutation the builder already ran proves nothing new.
- A green pipeline on an older commit is read as evidence for the head.
