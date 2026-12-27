---
name: adr
description: "Use when you need the file for a decision record, so people later see why a choice was made: numbered template with options and why they lost, consequences, index row and a five-line variant."
---
# Decision record file

One file per decision. It keeps the why; design detail lives elsewhere. Write one when the choice touches several parts or people, is costly to reverse, was argued over, or will make a newcomer ask why. Version bumps, code style and bug fixes do not need one.

## Fill in

Look for the existing decisions folder first and follow its numbering and naming. Without one, offer `docs/decisions/`. Create a new file; never overwrite.

- {number}: highest existing plus one, four digits; file name is number plus a short slug.
- {title}: the specific choice, such as "use X for Y".
- {status}: proposed, accepted, deprecated, or superseded by a linked number.
- {date}: from the system clock. A record written late also gives the original decision date.
- {context}: two to five sentences: problem and limits (time, skills, scale, existing systems, budget).
- {option}, {strength}, {cost}, {why not}: at least two rejected options where they exist; "decide later" counts. Set any scoring criteria before you score.
- {decision}: the choice and the main reason for it, in one to three sentences, no hedging.
- {good}, {bad}, {risk and mitigation}: at least one bad consequence.
- {reopen}: the assumption that, if it changes, sends you back here.
- {supersedes}: the replaced record's number, or none.

## Skeleton

```markdown
# {number}. {title}

Status: {status} | Date: {date}
Supersedes: {supersedes}

## Context
{context}

## Options
- {option}: good: {strength}. Cost: {cost}. Lost because {why not}.

## Decision
{decision}

## Consequences
- Good: {good}
- Bad: {bad}
- Risk: {risk and mitigation}

## Reopen if
{reopen}
```

Index row, added to the folder's index:

```markdown
| {number} | {title} | {status} | {date} |
```

Minimal variant for small calls:

```markdown
# {number}. {title} ({status}, {date})
Context: {context}
Options: {option}, lost because {why not}
Outcome: {decision}
Consequences: {good}; {bad}
```

When a decision changes, write a new record. In the old one change only the status line, to point at the new number. Never delete or rewrite it.

A whole record reads in about two minutes. Past two pages, it holds two decisions or a design.
