---
name: gap-register
description: "Use when a project's missing pieces (knowledge, checks, tools) need one ranked list: what is missing, proof, how to close it, what it is worth, what was decided. Nothing gets forgotten."
---
# Gap register

The result of looking for what a project lacks: each gap with its proof, the way to close it and what became of it. A row is never deleted. It installs as a new file at `docs/templates/gap-register.md`; look for an existing register of the same project and add to it first.

## Fill in

- {project}: the project or part that was searched
- {date}: day of this round
- {gap}: what is missing, one sentence
- {class}: the kind of gap in plain words, such as missing knowledge, missing check or missing tool
- {level}: critical (cannot work, loses data, leaks a secret, breaks the live system), high (wrong in a realistic case, or forces a rewrite later), medium (wrong at an edge, or will cause the next bug), low (clarity, small tidying)
- {evidence}: the file, failing case or output that shows the gap
- {real}: yes, or no with what you tried. Check it yourself before acting; a reported gap can be wrong
- {route}: adopt (use something that exists), add-on (extend it), new (write one), rule, checklist, hint, test gap, doc or none
- {applies}: when the remedy applies, and when it does not
- {cost}: what it adds to every session's listing, or none
- {value}: what closing it saves or prevents
- {risk}: what the remedy could break
- {trial}: whether it needs a trial before adoption, yes or no
- {status}: open, fixed in round N, or closed. A declined or dropped row is closed, with the reason in the row
- {top}: at most five row IDs to do now, in order
- {parked}: one line for each gap not listed or not worth doing now, with why
- {round}: round number
- {reviewers}: who looked in that round
- {found}, {listed}, {parked count}, {not real}: the counts

List at most 15 rows; the rest go to Parked. Gate: an open critical blocks all work, an open high blocks calling the register final, an open medium blocks closing the part of work it touches, and a low never blocks. A real critical or high closes only by a fix, or by a named person accepting the risk in the row; a reviewer or a model cannot decline it alone.

## Skeleton

```markdown
# Gap register: {project}
Updated: {date}
Rows are never deleted.

| ID | Gap | Class | Severity | Evidence | Real? | Route | Applies / not | Listing cost | Value | Risk | Trial? | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| G1 | {gap} | {class} | {level} | {evidence} | {real} | {route} | {applies} | {cost} | {value} | {risk} | {trial} | {status} |

## Top five to do now
{top}

## Parked
- {parked}

## Round {round}
Reviewers: {reviewers}
Counts: found {found}, listed {listed}, parked {parked count}, not real {not real}
```
