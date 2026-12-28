---
name: git-etiquette
description: "Use around any commit, branch or push: look first, message-only by default, commit only when asked, never push, stage by name, print a sync line."
---
# Git etiquette: the good path

Guardrail hooks block the dangerous commands. This skill is the other half: what correct, low-surprise git behaviour looks like, so the user never has to ask "did you commit?", "which branch?" or "pushed?".

## When to use

Any time a change is ready to be recorded or shared, and any time the user asks about the state of the repo.

## Procedure

1. **Look before acting.** `git status`, the current branch, `git log -3`. The user may work in their own terminal in parallel and may already have committed, pulled or pushed. If they have, say so and go on from the state you find.
2. **Read the project's branch policy first**: main only, feature branch by pull request, staging only, or one stacked branch. It lives in the project's agent instructions or memory, and it wins. When it says nothing: a new branch from the default branch for each piece of work, never from another feature branch unless the user says to stack.
   - Create it **without tracking** the default branch: `git switch --no-track -c <branch> origin/main`, then confirm with `git branch -vv`. A branch that tracks `origin/main` pushes its commits straight to the remote default branch on the next plain push.
   - Say the branch name and its base in one line.
3. **Message-only is the default.** When the user asks for a commit message, or work is done and they haven't said to commit: give a short conventional message (`fix(cart): …`, one line, a body only when the why isn't obvious), say that nothing is committed, and go on with the next piece of work. If they say they will commit it themselves, never run the commit.
4. **Commit only when the request asks for commits.** "Looks good" does not. Without that request, report the commit as not done and go on. With it:
   - organise first: remove scratch files, debug prints, stray logs
   - one concern per commit
   - stage files **by name**; never `git add -A` or `git add .`
   - before the first of several per-file commits, read the staged column of `git status --short`: staging one file by name does not empty what was already staged
   - check each split commit with `git show --stat`, and state the branch when you report it
   - never skip hooks; if a hook fails, fix the cause and make a new commit
5. **Pushing is the user's.** When the work is ready, name the remote branch it would go to and print the command for the user to run; do not run it.

```print
git push -u origin <branch>
```

6. **Merges are the user's** unless they hand them over: the branch goes up, they merge it.
7. **After a commit, print the sync line**: `HEAD=<short hash> on <branch> · ahead/behind origin 0/0 · tree clean`. "Ahead" and "unpushed" are measured against the branch's **own** upstream, not against `main`.
8. **Before a risky phase of work**, copy the changed files outside the repository (or commit, when commits were asked for), so a failed experiment can be thrown away cheaply.
9. **Scan what is staged for secrets before any commit**: keys, tokens, passwords, private hostnames, env files. If something matches, unstage that file, commit the rest, and report the file and the kind of secret, never its value.

## Examples

- "Give me a commit message": reply with one line, `feat(orders): add CSV export with date filter`, in a code block, and nothing else. No commit is run.
- "Commit it and move on": stage the four changed files by name, commit with a conventional message, print the short hash, start the next part. Nothing is pushed.
- "Push it": check which remote branch the local one tracks; print the push command for the user with that branch named, and if it is a shared branch, say so first.

## Anti-patterns

- Committing because the code was approved: approval of code is not approval to commit.
- Pushing to whatever the branch tracks without reading it: this can rewind a colleague's work.
- Stacking branches so one fix leaks into every later branch.
- `git reset --hard` or `git checkout -- <file>` as an undo on work that was never committed: it destroys it.
- Rewriting history without first saying, in plain words, what will change and what cannot be undone.
