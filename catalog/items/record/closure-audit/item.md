---
name: closure-audit
description: "Use when asking if everything is really finished and wrapped up, pushed and switched off, or whether it is safe to shut the laptop and walk away. Read-only check for unpushed or uncommitted work, pull requests, leftover tasks and running servers."
---
# Closure audit

"Is it pushed?" and "is anything left?" are one question: can you walk away. Answer both at once and change nothing.

## When to use

- Before closing the machine or ending a long session.
- Someone asks whether everything is pushed, or whether something is still running.
- "Is it all done?" is asked again, in other words or the same ones.

## Not for

- Committing, pushing or deploying: use commit-ship.
- Reviewing whether the change itself is good.
- Closing work by updating docs and recording lessons: use wrap-up.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | one repository with all its worktrees, plus what this session started |
| roles | none |
| gate | none, the audit only reads |
| isolation | none |

1. List the worktrees with `git worktree list`. Audit each and give one verdict per worktree.
2. In each, read changed and untracked files. Stashes are shared by the whole repository, so report them once.
3. Ask the remote, not your cached copy of it. "Up to date" in the status output only compares with the last fetch. The hash that `git ls-remote` prints for the branch should equal `HEAD`. A branch that is missing there was either never pushed or deleted after a merge: check the pull request state, or whether the change is in the main branch, before calling it unpushed. A detached worktree has no branch to ask about: its `HEAD` must be held by a remote branch (`git branch -r --contains HEAD` reads the last fetch, so confirm the branch it names with `git ls-remote`), else report it as not pushed. If the remote cannot be reached, give the age of the last fetch and say the push is unconfirmed.

```text
git status --short --branch
git stash list
git rev-parse HEAD
git ls-remote --heads <remote> <branch>
git log --oneline HEAD --branches --not --remotes
```

4. Run these in each worktree. The last command lists commits on its `HEAD` or any local branch that no remote-tracking branch holds, which catches the branch you forgot and commits on a detached `HEAD`. After a squash merge it can list commits that are already in the main branch, so check before reporting them.
5. List what this session started: servers, tunnels, watchers, background agents, paid compute. Give each its port, process or cost. Only claim "stopped" for what you observed.
6. If a pull request is open, check that its head equals the local `HEAD`, that approvals are for that head, and what the hosted checks say. A run with zero jobs is a failure. Report local tests and hosted checks as separate lines. Without a tool for the code host, say this part was not checked.
7. Files meant to stay private (notes, local state) should be ignored and untracked. The first command names the ignoring rule; the second should print nothing.

```text
git check-ignore -v <path>
git ls-files <path>
```

8. Look for leftovers: unfinished items in a plan this session made, drafts not saved or sent, a handoff note older than the last commit. Report them even when unasked.
9. Treat "it was pushed" from chat or from a helper agent as a claim. Check it yourself.
10. Answer in one line first, then details. See `references/answer-shapes.md`. Give each open entry the command that would resolve it, as text for the user to run.

## Stops

- A fix looks obvious: offer it, do not run it. The audit stays read-only.
- A check cannot run: write "not checked" with the reason, never "clean".
- A process you did not start is using a port: report it and leave it alone.

## Done means

- Every worktree has a verdict.
- A clean verdict states: tree clean, ahead 0 and behind 0, and the `HEAD` hash seen on the remote branch. For a merged and deleted branch or a detached worktree, it names the remote branch that holds the work instead.
- Everything else is listed with what it is and how to close it.
- Lessons from the audit go to wrap-up.

## Failure modes

- "Committed" reported as "pushed".
- One answer given for several worktrees.
- Ahead and behind read from a stale remote-tracking branch.
- The previous answer repeated when asked again. A second asking means check again.
