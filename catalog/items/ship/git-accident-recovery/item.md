---
name: git-accident-recovery
description: "Use when git went wrong: a tracked file that should be ignored, a wrong or misplaced commit, a stray pull, merge or push, or a committed secret. Rescue point first, then the gentlest undo."
---

# Git accident recovery: rescue point first, mildest undo

Hooks that prevent mistakes are no use after one has happened. The real hazard now is a rushed repair, such as a hard reset or checkout that wipes out the sole copy of someone's work.

## When to use

Git holds something it should not, or a change sits in the wrong place: a bad commit or branch, a push aimed at the wrong remote branch, a pull or merge nobody meant, a file that ought never to be tracked, an exposed secret, or a heap of dead-end experiments.

## Not for

- Everyday commits and pushes.
- Putting safeguards in place while nothing has gone wrong yet.

## Steps

1. **Halt and look.** Run `git status` and `git log --oneline -10`, add `git branch -vv` for tracking, `git stash list` for shelved work and `git reflog -15` for where HEAD has been, then tell the user in everyday words what took place.
2. **Save a way back before repairing anything.** Mark the present commit with a branch or a tag (`git branch rescue/<date>`). Uncommitted work also gets copied to somewhere outside the repository, because no second copy of it exists and a stash is not safe storage.
3. **Name the kind of accident, then take the gentlest remedy.**

   | The accident | Gentlest remedy |
   |---|---|
   | Bad message or forgotten file, newest commit, still local | Amend it; never once it is pushed |
   | A commit that should go, still local | `git reset --soft HEAD~1`, which leaves its changes staged |
   | Right commit, wrong local branch | Cherry-pick onto the proper branch and take it off the other |
   | Bad commit already pushed | `git revert`, adding a fresh commit and keeping history |
   | It sits on a branch other people work from | Revert as well; forcing needs an explicit yes from you and the branch owner knowing |
   | Unwanted pull or merge, not yet pushed | While in progress, `git merge --abort`; afterwards, with the rescue point made, reset to the earlier commit that the reflog shows |
   | A tracked file meant to be ignored | `git rm --cached <file>`, list it in `.gitignore`, commit; it remains on your disk, but other clones lose their copy when they pull that commit |
   | A secret went into a commit | **Rotate the secret first** (revoke it and issue a new one), since deleting it from history does not make it private again |

   After rotating, take a committed secret out of history. If only your newest local commit holds it, remove it from the file and amend; the rescue branch still holds it, so keep that branch local. If it is older or pushed, use `git filter-repo` (a separate install) on a fresh clone: `--invert-paths --path <file>` drops a whole file, `--replace-text <list-file>` replaces the values listed in a file that you keep outside the repository. This rewrites history, so it needs a yes. The forced push is handed over as text, every other clone must be replaced with a fresh one or cleaned, and forks or cached views on the host can still hold the old commits.
   | Failed experiments, none committed | Return to the last commit once anything useful is saved |

4. **Say what will happen before doing it**: the effect of the command, what is irreversible, and how the rescue point covers you. Rewriting history, forcing a push or throwing work away waits for a yes from the user.
5. **Carry it out and check the result** using `git status` and `git log`; open the files that matter to the user and make sure their content survived.
6. **Delete the rescue branch** only after the user agrees that all is well.
7. **Stop a repeat** with an ignore rule, a guard hook or a line in the project rules.
8. A command that touches a remote is printed for the user. You do not run it.

## Stops

- History rewrites, forced pushes and discarded work need the user's yes first.
- Remote commands are handed over as text.

## Done means

The outcome has been checked, the user's files read as expected, the rescue point stays until they release it, and the cause is closed off.

## Examples

- **A scratch folder belonging to an agent got committed.** While local, run `git rm -r --cached <folder>`, ignore it and amend. After a push, do the same in a new commit. Either way the folder is still on your disk, but other clones lose their copy when they pull that change.
- **A string of experiments went nowhere, all uncommitted.** Throwing them out is quick and irreversible, so keep the one useful file elsewhere, show what goes, wait for the yes, then bring the tree back to the newest commit.

## Failure modes

- "Restoring" a never-committed file through `git checkout -- <file>` or `git reset --hard`, which writes over its only copy.
- Hiding an error by forcing over a branch that others share.
- Calling a leaked key dealt with because it left the file; it must be rotated.
- Acting first and explaining later.
- Piling patches on a broken state when stepping back a commit is cleaner.
