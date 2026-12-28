---
name: git-accident-recovery
description: "Use when git went wrong: a wrong or misplaced commit, an accidental pull, merge or push, a tracked file that should be ignored, a leaked secret. Rescue point first, then the mildest undo."
---
# Git accident recovery: rescue point first, mildest undo

Prevention hooks do not help once the mistake is made. The danger then is the fix: a hurried hard reset or checkout that destroys the only copy of the work.

## When to use

A wrong commit, a commit on the wrong branch, a push to the wrong remote branch, an accidental pull or merge, a file that should never have been tracked, a leaked secret, or a pile of failed experiments to throw away.

## Procedure

1. **Stop and read the state.** `git status`, `git log --oneline -10`, `git branch -vv`, `git stash list` and `git reflog -15`. Say in plain words what actually happened.
2. **Make a rescue point before any fix.** Create a branch or tag at the current commit (`git branch rescue/<date>`). If there is uncommitted work, copy those files outside the repository: an uncommitted file has no other copy, and a stash can be lost.
3. **Classify the accident and choose the mildest tool:**

   | What happened | Mildest fix |
   |---|---|
   | Wrong message, or a file missing from the last local commit | Amend, only if not pushed |
   | Local commit that should not exist | `git reset --soft HEAD~1` keeps the changes staged |
   | Commit landed on the wrong local branch | Cherry-pick it to the right branch, then remove it from the wrong one |
   | Pushed commit that is wrong | `git revert` makes a new commit; no history rewrite |
   | Pushed to a branch others use | Revert. Never force-push here |
   | Accidental pull or merge, not pushed | `git merge --abort` if in progress; otherwise reset to the pre-merge commit found in the reflog, after the rescue point exists |
   | File tracked that should be ignored | `git rm --cached <file>`, add it to `.gitignore`, commit. The file stays on disk |
   | Secret committed | **It must be rotated**, by the user, first thing in the report. Removing it from history does not un-leak it |
   | Several failed uncommitted experiments | Go back to the last commit, after saving anything worth keeping |

4. **Say it, then do what can be undone.** One line: what the command changes and what the rescue point protects. Then run it without asking when the rescue point brings everything back: a soft reset, a revert, a cherry-pick, `git rm --cached`, an amend or a reset of commits that were never pushed. **Leave out and list, with the exact command,** what can't be taken back: rewriting pushed history, a force-push, deleting untracked files, dropping a stash.
5. **Run it, then verify** with `git status` and `git log`, and confirm the files the user cares about still have their content.
6. **Leave the rescue branch** and the copied files in place, and name them with the command that removes them.
7. **Close the hole**: a `.gitignore` line, a guard hook, or a note in the project rules.
8. Anything that would go to a remote is printed for the user to run, never run by you.

## Examples

- **An agent's working folder was committed by mistake.** Not pushed: `git rm -r --cached <folder>`, add it to `.gitignore`, amend. Pushed: the same, as a new commit. The folder stays on disk both ways.
- **Several experiments failed, nothing was committed.** Going back is cheap but destructive: copy every changed and untracked file outside the repository first, then restore the tracked files to the last commit. Leave untracked files where they are and list them.

## Anti-patterns

- `git checkout -- <file>` or `git reset --hard` as a "restore" on a file that was never committed. It overwrites the only copy.
- Force-pushing over a shared branch to hide a mistake.
- Deleting a leaked key from the file and calling it handled. Rotate it.
- Fixing first and explaining after.
- Stopping to ask when the rescue point already covers the step.
- Patching forward on top of a broken state when going back one commit is cleaner.
