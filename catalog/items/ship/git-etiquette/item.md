---
name: git-etiquette
description: "Use for any commit, branch or push: look first, message-only by default, commit only on a go, stage files by name, hand you the push command, say what is committed and pushed."
---

# Git etiquette: the good path

Hooks can block dangerous commands. This covers the rest: git handled so predictably that nobody has to wonder whether it was committed, what branch it is on or whether it went up.

## When to use

A change is ready to be saved or shared, or someone asks what state the repository is in.

## Not for

- Undoing something that already went wrong.
- Tidying up worktrees.

## Steps

1. **Check before you touch.** Read `git status`, the branch you are on and `git log -3`. The user can be busy in a second terminal and have committed, pushed or pulled meanwhile; when that is so, report it and stop.
2. **Find the project's rule for branches** in its agent instructions or memory: work straight on main, pull requests from feature branches, staging alone, or a single stacked branch. That rule beats the default, which is a fresh branch off the default one per piece of work and no stacking on a feature branch unless the user asks.
   - Make it **with no tracking link** to the default branch, `git switch --no-track -c <branch> origin/main`, and check using `git branch -vv`. With a link to `origin/main`, a bare push would deliver your commits directly onto the remote default.
   - State the new branch and what it grew from, in one line.
3. **Offer words, not a commit, by default.** Asked for a message, or finished without any request to commit: write one short conventional line (`fix(cart): …`), add a body only for a non-obvious reason, and stop there. A user who says they will do the commit does it; you do not.
4. **Commit once they ask for the commit.** Praise such as "looks good" does not ask for it. After that:
   - tidy away the scratch files, stray logs and debugging output that you made yourself
   - keep each commit to a single concern
   - add files **by name**, never `git add -A` and never `git add .`
   - when splitting into per-file commits, first inspect what is staged in `git status --short`, as adding one named file leaves earlier staged ones in place
   - confirm each part with `git show --stat` and mention its branch in your report
   - every commit runs its hooks, never bypassed; a failing one means fixing the cause and committing anew
5. **The user does the pushing.** Say which remote branch would receive the work and give them the command to run themselves; do not run it.

```print
git push -u origin <branch>
```

6. **The user also merges**, unless that job was given to you: once the branch is pushed, the user merges it.
7. **Follow each commit with a status line**: `HEAD=<short hash> on <branch> · ahead/behind origin 0/0 · tree clean`. Count ahead and unpushed against the upstream of this very branch rather than `main`.
8. **Ahead of a new phase**, suggest a checkpoint commit, which makes a bad experiment cheap to drop.
9. **Before any commit, search the staged changes for secrets**: tokens, keys, passwords, env files, internal hostnames. On a hit, take it out of the stage and halt instead of working around it.

## Stops

- They have already committed, pushed or pulled: tell them and stop.
- Nobody asked for a commit: supply the message alone.
- A likely secret is staged: unstage it and halt.
- Push and merge belong to the user.

## Done means

What was asked for is in their hands: the message, or the requested commit with its status line, or a push command ready to run.

## Examples

- "I need a commit message": answer with just `feat(orders): add CSV export with date filter` in a code block and run nothing.
- "Commit this, then carry on": add the four edited files one by one by name, commit, show the short hash and begin the following part, leaving the remote untouched.
- "Push it": look up what the local branch tracks. A shared target means stopping to ask; else hand over the push command.

## Failure modes

- Taking approval of the code as a request to commit it.
- Pushing wherever the branch happens to point, unread; a colleague's work can be rolled back that way.
- Branches stacked so that one fix seeps into all the later ones.
- Using `git reset --hard` or `git checkout -- <file>` to undo never-committed work, which destroys it.
- Changing history before explaining plainly what moves and what cannot come back.
