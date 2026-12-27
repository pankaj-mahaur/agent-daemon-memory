---
name: design-decision-ledger
description: "Use when you want to remember a design decision: which look was approved, what was rejected or reverted, and why something odd is on purpose, so nobody undoes it or suggests it again later."
---
# Log of design decisions

One tracked file that records design choices someone could undo by mistake. It is not a changelog of small edits.

## Fill in

Look for an existing ledger first and add to it. Read it before you propose a look or tidy an inconsistency.

- {project} and {path}: the name and where the file is tracked.
- {who}: the person who made the call. If it is unclear who may decide, ask.
- {why}: the reason. Without it nobody can judge later whether the choice still applies.
- {if tempted}: what to do when someone wants to "fix it back".
- {date}: from the system clock. {decision}: the choice in one line.
- {idea} and {reason, in the user's own words}: a rejected proposal and why.
- {what} and {scope}: the approved thing and how far the approval goes.
- {what changed} and {cause}: for a reversal.
- {difference}: a deliberate departure from the design or a rule.
- {question} and {default}: an open point and the proposal.

Entry rules:

1. Record only what the user literally said or corrected. Your inference is not an entry, and silence is not approval.
2. Keep the wording narrow. Approving a direction or prototype does not cover building it into the product, and approval for one area does not extend to others.
3. Never delete an old row. Mark it reversed or superseded, and put a banner at the top of a replaced document naming its replacement and date.
4. A choice that breaks a recorded rule or moves a recorded baseline names that rule.

## Skeleton

```markdown
# Design decisions: {project}

| Date | Decision | Who | Why | Status | If tempted to fix it back |
|---|---|---|---|---|---|
| {date} | {decision} | {who} | {why} | active / reversed / superseded | {if tempted} |

## Rejected, do not offer again
- {idea}: {reason, in the user's own words}

## Approved
- {what}, {date}, scope: {scope}

## Reversals
- {date}: {what changed}, because {cause}

## Deliberate differences from the design file or general rules
- {difference}: {why}

## Pending (not built until answered)
- {question}. Proposed default: {default}. Raised: {date}
```
