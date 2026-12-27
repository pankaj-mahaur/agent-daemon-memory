---
name: area-guard-card
description: "Use when one folder or module is scary to change, such as migrations or billing: a guard skill of its unwritten rules, traps, ask-first actions and checks, read before anyone edits it."
---
# Area guard card

A short skill that fences one sensitive area. Whoever works there reads it before touching anything. It guides; tests, hooks and CI enforce.

## Fill in

Pick one area with one kind of hazard; two hazards mean two cards. Look for an existing guard or rule page first and edit that. Before writing, read the entry points, the wrapper everything goes through, the contract and type files, the config, and recent fixes and reverts. Every line comes from something you read.

- {area}: the name, one area only.
- {triggers}: file globs, identifiers and the phrases a person would say. They go in the description, or the card never loads.
- {preflight}: files to read at the change site and the command that shows current state (latest migration, live config). Code wins over docs.
- {map}: each piece, its job, and what must change with it. Search by name too: dynamic code paths escape the type checker.
- {rules}: one line each, with the failure it prevents. Look for: files never edited once shipped; the one central path with no bypass; a deliberate order or veto; a fixed check or threshold that a model must not replace; response shapes old clients still read (adding a field is usually safe; renaming, removing or retyping is not); changes split over releases (add and backfill, switch callers, remove); steps that must be safe to run twice; values never logged.
- {traps}: each with its reason. Look for: a dev reloader that keeps old environment values; per-attempt timeouts (worst case is attempts times timeout, plus backoff); long locks on large tables; retries on errors that cannot succeed.
- {ask}: actions that wait for the user's yes: destructive or retyping changes, dependency or model swaps, lowering a safety threshold, prompt text edits, hand-run production commands, production data exports.
- {commands}: exact verification commands. Where state exists, on a disposable copy, never on live data, run from empty and again on top of the last shipped state, then compare the affected response field by field, not only the status code.
- {audit}: yes or no questions restating the risks. One "no" means not done.
- {never}: the shortcuts people actually try here.

Delete any line that would fit any codebase, or that a linter already enforces (name the check instead). Every path and command must exist. Keep the filled card under 8,000 characters and show it to the user before saving. If the area is a dataset, add source, licence, fields and known issues.

## Skeleton

```markdown
---
name: {area}-guard
description: "Use before changing {triggers}."
---
# {area} guard

## When to use
{triggers}
## Read first
{preflight}
## Connected files
{map}
## Hard rules
{rules}
## Traps
{traps}
## Ask first
{ask}
## Verify
{commands}
## Done audit
{audit}
## Do not
{never}
```
