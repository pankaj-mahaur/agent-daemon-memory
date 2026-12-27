---
name: git-branching-and-commits
description: "Use when choosing a branching model, writing a commit header, deciding merge or rebase, sizing a pull request, numbering versions or setting git config. A lookup card."
---
# Git branching and commits

Read when: you have to decide how work is branched, committed, reviewed or released.

A project's written branch policy overrides everything here. For making a commit or push now, see <<item:git-etiquette>>; for repairing a mistake, <<item:git-accident-recovery>>.

## Branching models

Choose by release rhythm first, team size second: one shared trunk, or long-lived release lines.

| Model | Shape | Fits | Costs |
|---|---|---|---|
| Hosted flow | one deployable default branch, short branches, review and checks, deploy after merge | continuous delivery, any team size | needs a trustworthy default branch |
| Trunk-based | branches live one or two days, or direct commits; unfinished work behind flags | frequent deploys, experienced teams | needs strong automated checks |
| Release branches | integration branch plus release and hotfix branches, both merged back to the two long branches | scheduled or versioned releases, several supported versions | heavy for anything else |

Branch names: a kind prefix (`feature/`, `fix/`, `hotfix/`, `release/`, `experiment/`), short hyphenated words, an issue number if there is one.

## Commit messages

```text
type(optional-scope): short imperative subject

Why the change is needed, and what a reader cannot see in the diff.

BREAKING CHANGE: what callers must now do
Closes #123
```

- Subject about 50 characters, no full stop.
- `feat` and `fix` drive version numbers. Also `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`, `style`, `revert`.
- A breaking change takes `!` after the type or scope, or the footer above.
- One concern per commit. Stage by file name or by patch; staging everything with a dot sweeps in secrets and scratch files.
- Good: `fix(auth): reject expired reset tokens`. Bad: `update stuff`.
- Set `commit.template` to a file when a team wants the shape prompted.

## Merge or rebase

| Situation | Use |
|---|---|
| Bringing your own unshared branch up to date | rebase |
| Anyone else builds on the branch, or it is protected | merge |
| Noisy commits on your own branch | squash them: an interactive rebase before review, or a squash merge at the end, then delete the branch |
| Undoing something already shared | a revert commit, not a history rewrite |

After rebasing your own already-pushed branch, push with `--force-with-lease`, never plain `--force`.

The trap: during a rebase the sides of a conflict are swapped compared with a merge. "Ours" is the branch you are rebasing onto; "theirs" is your own commit being replayed.

Conflicts stay small when branches are short and updated often. Run the tests after resolving, before continuing.

## Pull requests

- Title like a commit subject.
- Description: what, why, how, how it was tested, screenshots for interface changes, linked issue.
- One concern. Aim under about 400 changed lines; split larger ones.
- A fork that has drifted behind upstream, or unrelated commits in the list: fetch the original project and rebase only your own commits onto its default branch.
- Read your own diff first. A reviewer checks correctness, edge cases, tests, security and readability.

## Releases

- Version MAJOR for breaking changes, MINOR for compatible features, PATCH for fixes. A `0.x` version promises no stability.
- Use annotated tags and push the tag by name; a plain branch push does not send it.
- Never move a published tag; cut a new version.
- Build the changelog from the commits between the previous tag and this one.

```print
git tag -a v1.4.0 -m "v1.4.0"
git push origin v1.4.0
git log v1.3.0..v1.4.0 --oneline
```

## Settings by symptom

Change a setting when it cures a problem you have, at the narrowest level that covers it: one repository before the whole machine.

- Commits carry the wrong author: set the identity inside that repository.
- Pulling creates merge commits nobody wanted: tell pull either to rebase or to fast-forward only.
- Diffs of moved or reordered code are hard to follow: try another diff algorithm, such as `histogram`.

## Ignore files and secrets

Ignore dependencies, build output, env files, editor and system files, logs, coverage and caches. Ignoring does not untrack a file already committed. A secret that was committed stays in history: rotate it first.
