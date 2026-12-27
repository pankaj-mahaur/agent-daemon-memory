---
name: locked-decisions
description: "Use when an idea that already failed or was ruled out keeps being suggested again. A table of what was tried, why it failed, the rule now and what would have to change to reopen it."
---
# Rejected and settled approaches table

One table per area that records what was tried and rejected, or settled after a trial, so it is not proposed again without a new reason. Keep it with the decision records.

## Fill in

Before proposing a change in an area, read its table. If none seems to exist, search the decisions folder and the docs for it before starting one.

- {area}: the part of the system the table covers.
- {decision}: the settled point, in one line. One point per row.
- {tried}: what was actually built or run.
- {why it failed}: the cause, not "it did not work". Without the cause nobody can tell whether it still holds.
- {rule now}: what to do instead.
- {evidence}: a date plus a run, commit or measurement that shows the failure.
- {reopen if}: the changed constraint, new version or new measurement that would justify another look.
- {superseded}: date and reason when a later choice reverses the row; empty while it is in force.

Rules for rows:

- A row needs a real attempt. A preference or a guess is not evidence and stays out.
- To reopen a row, state what is new. If nothing is, follow the rule.
- When a row is reversed, keep it and fill {superseded}. Deleting it invites the old idea back.
- Show a new or changed row to the user before writing it into the project.

Check before saving: every row in force has both a cause and evidence.

## Skeleton

```markdown
# {area}: locked decisions
Read before proposing a change here. Reopen a row only with something new.

| Decision | Tried | Why it failed | Rule now | Evidence | Reopen if | Superseded by |
|---|---|---|---|---|---|---|
| {decision} | {tried} | {why it failed} | {rule now} | {evidence} | {reopen if} | {superseded} |
```
