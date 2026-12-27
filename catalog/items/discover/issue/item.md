---
name: issue
description: "Use when one unit of work needs an issue body that someone outside the discussion can pick up. Gives the fields and the skeleton."
---
# Issue body

Once published, this body is the contract; earlier chat is only background. It installs as a new file at `docs/templates/issue.md` and never replaces an existing one.

Before publishing, check:

- No file path or line number. Items wait, and code moves.
- At least one acceptance check, each provable on its own. "Works correctly" is not a check.
- It states outcomes, not an order of code changes, so the worker explores the code afresh.

One exception: a trimmed prototype fragment (a state machine, schema or type shape) may be inlined when it is more exact than prose. Mark it as from a prototype.

For raw outside feedback, keep the requester's wording beside the item and turn anything unclear into a question. Merge two requests only when they share a root cause, and say so.

## Fill in

- {title}: short, names the behaviour, in the project's own words
- {parent}: the item or document it comes from; delete the section if none
- {category}: something broken, or a new or better capability
- {summary}: one line
- {today}: what happens now; for a defect, the broken behaviour
- {wanted}: end-to-end behaviour afterwards, including edge and error cases
- {interfaces}: type names, signatures or config shapes that change, and why; "unknown" if not known
- {checks}: each with the observation that proves it
- {depends on}: real identifiers of blocking items, or "can start now"
- {mode}: "agent" or "person"; for a person say why (judgement, outside access, design decision, manual testing)
- {out of scope}: neighbouring things that must not change

## Skeleton

```markdown
# {title}
## Parent
{parent}
## Category
{category}: {summary}
## Today
{today}
## Wanted
{wanted}
## Key interfaces
{interfaces}
## Acceptance checks
- [ ] {checks}
## Depends on
{depends on}
## Mode
{mode}
## Out of scope
{out of scope}

Close only with evidence for each check.
```
