---
name: git-write-gates
description: "Use when nothing may be committed, pushed, merged, rebased, reset, discarded or deleted in git without your permission. Each action needs its own yes, and one yes never covers the next."
---
# Ask before git writes

## Rule

1. Commit, push, merge, rebase, reset, overwriting remote history, deletion, discarding uncommitted changes (restore, clean, dropping a stash), opening a pull request and release each need an explicit go for that action. Before a hard reset or a discard, show what would be lost. Liking the code is not a go; a commit yes is not a push yes; a push is not a deploy. Where automation deploys on merge, say the merge is a deploy.
2. Follow the project's branch policy. With none, branch from the default branch.
3. Create the branch before touching code: announce name and base, then run `git switch --no-track -c <branch> origin/<default-branch>`, so that a later push cannot follow tracking to the default branch. `git branch -vv` must not show the default branch as upstream.
4. Before a commit, print branch and remote. Stage files by name: no `git add -A`; keep hooks on.
5. Check whether the person already did it in their own terminal.
6. Another session or colleague's branch: check `git worktree list`; read, do not write.
7. Explain history rewrites in plain words first. List deletions and wait.
8. After shipping, report the commit hash, tree state and ahead/behind.
9. By default, show the push as a command for the person. Run it yourself, a single time, only when they tell you to now. Forcing, or pushing to the default branch or a shared branch someone else made, needs its own question that names it. A deploy or send that belongs to them is shown the same way. The push form:

```print
git push -u origin <branch>
```

## Why

A push to the wrong branch puts unreviewed commits in front of others or starts a release, and a forced push can overwrite their work.

## Exceptions

- A project rule or session order may pre-approve commits for a named task. It does not extend to push, merge, deploy or deletion.
- A general "do not ask" does not cover deletion, spending, push, merge, deploy or release.
- The project's own instructions win where they are stricter.
