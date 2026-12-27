---
name: research-note
description: "Use when you want to jot down what was dug up, where each claim came from and which bits are still uncertain. A note template for an investigation's outcome and what would change the conclusion."
---
# Research note

The file research leaves behind. It installs as a new file at `docs/templates/research-note.md` and never replaces an existing one. File the filled note where the next session will look, after searching there for an earlier answer.

## Fill in

- {question}: one answerable question, or three to six sub-questions
- {decision}: what this is meant to decide
- {date}: day of writing, as YYYY-MM-DD
- {answer}: the finding or recommendation first, a few sentences in your own words
- {confidence}: high, medium or low
- {claim}: one checkable statement per row
- {label}: sourced (read at its own source), seen (tried or observed first-hand), user-supplied (the user said so, not checked) or inferred; a claim that could not be checked goes under Unverified instead
- {link}: the page or file read
- {source date}: when the source was published or updated, or "undated"
- {seen}: when you looked
- {comparison}: only when weighing options: a table by the user's criteria with fees, limits, floors, caps and licence; otherwise "none"
- {unverified}: unconfirmed claims, single-source claims and questions with no good information ("insufficient data" is a valid entry)
- {reopen}: facts or events that would change the answer; never empty; a deferred option gets the event that unlocks it
- {next step}: one action, and where the decision gets recorded

## Skeleton

```markdown
# Research: {question}
Decision: {decision} | Date: {date}
## Answer
{answer}
Confidence: {confidence}
## Claims
| Claim | Label | Link | Source date | Seen |
|---|---|---|---|---|
| {claim} | {label} | {link} | {source date} | {seen} |
## Comparison
{comparison}
## Unverified
{unverified}
## What would change the answer
{reopen}
## Next step
{next step}
```

## Fill checks

- Every claim row has a label and both dates.
- Each claim the decision turns on was read at its original source. If only a second-hand source exists, say so.
- Where two reports disagree, the originator's own document settles it, not a third opinion.
- Count the items yourself, not the advertised total. Apply a discount once, after checking the seller has not already applied it.
- In fast-moving topics, prefer sources from the last twelve months and flag older ones.

Variants: a claim check marks each claim true, false or partly, with the evidence. A competitor study ends with a few things to copy, one to reject and one gap, inferred points marked.
