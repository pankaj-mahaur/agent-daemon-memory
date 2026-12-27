---
name: gotcha-ledger
description: "Use when a weird error or quirk cost real time, or new people should avoid traps the project already fell into. One running table with the cause and fix of each, one row each."
---
# Gotcha ledger

One table per project for traps whose error message points the wrong way. Look for an existing ledger or gotchas file first and add to it. Otherwise it goes in `docs/gotchas.md`. Search it by error text before you debug.

## Fill in

- {project}: the project name
- {symptom}: the error text or behaviour, copied exactly, so a search finds it
- {cause}: the real cause in one sentence; if it is only a guess, begin with "suspected"
- {fix}: the command or change that worked
- {check}: what would catch it next time (test, lint rule, startup assertion, pipeline step), or "none yet"
- {dates}: every date it was hit, newest last
- {scope}: project (only here), stack (any project on the same tools) or generic (any project)
- {version}: the tool or library version where you saw it, or "any"

Add a row only when the trap cost you real time and the next person cannot see the cause from the message. Strip keys, tokens, hosts and personal data from the symptom.

## Skeleton

```
# Gotchas: {project}

Search this file for the error text before debugging.

| Symptom | Cause | Fix | Scope | Version | Check | Seen |
|---|---|---|---|---|---|---|
| {symptom} | {cause} | {fix} | {scope} | {version} | {check} | {dates} |

## Promotion rule

- Seen once: the row is enough.
- Scope is stack or generic: propose it as a shared lesson now.
- Three rows share one cause: propose one rule or skill that covers them.
- Seen twice: build the check now and name it in the Check column.
- No check possible: add one line to the project's instruction file that says what to do, and write "instruction" under Check.
- Check built: break it on a disposable copy and see it fail. Then delete the row, or keep it only if the message still misleads.
- Version moved past the trap, or the code is gone: confirm, then delete the row.
```
