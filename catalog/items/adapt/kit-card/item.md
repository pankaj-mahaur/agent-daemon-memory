---
name: kit-card
description: "Use when you want the skills and tools suggested for a repo on one page to say yes or no to: up to 12 picks with their evidence, plus what was skipped and why, so it is not suggested again."
---
# Kit card

The approval view of a selection: what to enable, why, and what was left out. It records a proposal; installing is a separate act.

Keep at most 12 items in total. A phase with nothing stays on the card as `none`, so the hole is visible. Each pick needs proof from the project's own files; "might be useful" goes to Skipped. List every candidate you considered and rejected: without that, the next run proposes it again.

## Fill in

- {project}: repository or product part
- {date}: day of the proposal
- {revision}: commit the evidence was read at
- {item}: catalog id
- {evidence}: the file or fact that justifies it
- {when}: one line on when to reach for it
- {adds}: what it adds to every session, or nothing for a typed item
- {source}: licence and source for a third-party item, else own catalog
- {install command}: the command for one pick, typed by the person
- {skipped item}: a candidate not proposed
- {reason}: already covered, wrong stack, too heavy, not needed yet, or other in one line
- {revisit}: what would change the answer, or never
- {count}: number of items picked
- {decision}: accepted, accepted with changes, or rejected, and by whom

## Skeleton

```markdown
# Kit: {project}
Date: {date}
Read at: {revision}
Picked: {count} of 12 at most

| Phase | Item | Evidence | When to use it | Adds per session | Licence and source |
|---|---|---|---|---|---|
| start | {item} | {evidence} | {when} | {adds} | {source} |
| build | {item} | {evidence} | {when} | {adds} | {source} |
| verify | {item} | {evidence} | {when} | {adds} | {source} |
| ship | {item} | {evidence} | {when} | {adds} | {source} |
| maintain | {item} | {evidence} | {when} | {adds} | {source} |

## Skipped
| Item | Reason | Revisit when |
|---|---|---|
| {skipped item} | {reason} | {revisit} |

## Install (you type)
{install command}

Decision: {decision}
```
