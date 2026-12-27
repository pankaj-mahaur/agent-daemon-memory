---
name: conventions-card
description: "Use when decision records, changelog, handoffs or backlog have mixed formats or names, or nobody knows who approves them or when they are updated. A one-page card of house rules per record."
---
# Record conventions card

One page: for each kind of record, its format, name, approver and the moment it is touched. Paths and privacy belong to the layout card (<<item:record-layout-card>>), so no path is written twice.

## Fill in

Look first for an existing card, by default `docs/conventions.md`. If there is one, show changes line by line; if not, show the filled card and let the user save it there.

Read the existing records first and copy the pattern they already follow. Ask only about what is mixed or missing. Do not write rules the project will not follow.

- {format}: headings or line shape, or "none".
- {naming}: file or entry naming, lowercase with hyphens unless the project differs.
- {approver}: a role, or "none". A rule nobody can approve is not a rule.
- {when touched}: the event that triggers an update.
- {changelog style}: grouping and tense. Only shipped, notable changes go in.
- {who agrees to changes} and {where noted}.

A record type the layout card does not list may carry its path in its row.

## Skeleton

```markdown
| Record | Format | Naming | Approver | Touched when |
|---|---|---|---|---|
| Decision record | {format} | {naming} | {approver} | a choice is made: what, why, what would reopen it |
| Changelog | {format} | {naming} | {approver} | a behaviour change ships |
| Handoff | {format} | {naming} | {approver} | work pauses |
| Status notes | {format} | {naming} | {approver} | the state moves |
| Backlog or plan | {format} | {naming} | {approver} | intent appears; done items get date and commit |
| Session log | {format} | {naming} | {approver} | a task finishes |
| Lasting facts | {format} | {naming} | {approver} | a fact is learned or changes |

Changelog style: {changelog style}
Paths: see the record layout card.
To change this card: {who agrees to changes}, noted in {where noted}.

Always:
- One home per fact; link, do not copy.
- Search before creating; edit in place, no "v2" files.
- Docs say what shipped and was checked; intent goes to the backlog.
- Absolute dates. No secrets or personal details.
```

If the team uses a tracker, live work state changes there first; keep a local copy only if it adds something.
