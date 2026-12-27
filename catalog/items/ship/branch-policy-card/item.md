---
name: branch-policy-card
description: "Use when a project has no written branch policy. A one-screen card for default branch, merge and deploy rules, naming and how far commits may go."
---
# Branch policy card

Record the policy once in the project docs, so git and release work reads it instead of guessing.

## Fill in

Take each answer from evidence: repository settings, branch protection, CI triggers, contributing notes, recent history. Ask the project lead for the rest. Write "unknown" rather than invent. Use roles, not people's details, and no secrets.

- {default branch}: the branch work merges into
- {who merges}: the role allowed to merge
- {branch from}: the branch a task branch starts from
- {tracking}: what a new branch tracks; suggested: a feature branch does not track the default branch
- {naming}: the pattern, for example area/task
- {stacking}: allowed or not
- {protected}: branches that refuse direct pushes
- {deploy map}: which branch deploys where, and whether a push deploys by itself
- {reviews}: approvals required
- {commit dial}: message-only, on-go or each-step
- {dial meaning}: the meaning of the chosen dial, from the line below
- {checked}: the date you verified the card

Commit dial: message-only proposes the message; on-go commits when told; each-step commits after each step. Pushing always needs its own OK.

## Skeleton

```text
# Branch policy

| Rule | Value |
|---|---|
| Default branch | {default branch} |
| Who merges | {who merges} |
| Branch from | {branch from} |
| Tracking | {tracking} |
| Naming | {naming} |
| Stacking | {stacking} |
| Protected | {protected} |
| Deploy map | {deploy map} |
| Reviews | {reviews} |
| Commit dial | {commit dial} |

Commit dial {commit dial}: {dial meaning}. Pushing always needs its own OK.
Before the first edit: update the branch named in Branch from, create the
task branch, and confirm with `git branch --show-current` that the current
branch is the task branch.
Last checked: {checked}
This card wins over general guidance. If the repository disagrees, ask, then update it.
```
