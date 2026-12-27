---
name: plan-short
description: "Use when you want a short written plan of a small fix or tweak before it is made: what you intend to modify, which files and how it gets checked, on one page you can read and approve quickly."
---
# Short plan for a small change

For a small change you understand, done in one or two sessions. Context comes first as evidence; verification comes last as proof. It installs as a new file at `docs/templates/plan-short.md` and never replaces an existing one. Leave out risk tables, decision tables and revision logs; needing them means you want the long form.

## Fill in

- {result}: what the reader gets, without jargon
- {test command}: what runs the tests here
- {branch}: working branch and its starting point, normally {default branch}
- {commit rule}: when commits happen and who may push or merge
- {asks}: the user's requests and choices, dated and brief
- {measured}: the present state, each figure or cause with the file or command that showed it
- {off limits}: parts not to touch
- {change}: exact values, names and behaviour, not intentions; each doubtful request marked do it, you decide, or leave it, with why
- {files}: each touched file and its edit
- {reuse}: existing code used
- {edge cases}: one line each, only those this change meets, such as nothing to show, a failure, a repeat call, a small screen
- {scenarios}: situation and the observation that counts as success
- {real setting}: where behaviour is genuine, such as a production build, a narrow device or the public address
- {after}: documents, handover note, who to tell

## Skeleton

```markdown
# {result}
Branch: {branch} | Commits: {commit rule}
## Context
Asked: {asks}
Today: {measured}
Do not touch: {off limits}
## Change
{change}
## Files
{files}
Reuse: {reuse}
## Edge cases
{edge cases}
## Verification
Run: {test command}
Try: {scenarios}
Where it is real: {real setting}
After: {after}
```

## Before you show it

- Every complaint in Context has a matching scenario under Try.
- At least one scenario checks that something is gone or stays hidden.
- A change to stored data or a shared module carries a deploy-order note, with a fallback if order matters.
- A deliberate non-change is stated where it arises, with its reason.
- For two sessions: finish one slice with the rest stubbed, have the user look, then widen.
