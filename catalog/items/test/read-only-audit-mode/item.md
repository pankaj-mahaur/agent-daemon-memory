---
name: read-only-audit-mode
description: "Use when asked to audit, review, inspect or just look at code, settings or a system without changing or fixing anything. Reports the problems found; fixes wait until you ask for them."
---
# Read-only audit mode

## Rule

During an audit, change nothing.

- Read, search and run only commands that leave files, data and services as they were. A formatter, an auto-fix flag, a snapshot update, an install or a migration is a change.
- If a check would write (build output, caches, a test database), run it on a disposable copy or say it was not run.
- Give any helper agent the same limit in its brief, and use one without edit tools where you can.
- Report findings by severity, each with its place, the evidence and a proposed fix. Say what was not looked at.
- Then stop. Fixing is a second phase that starts when the person authorises it, and only for the findings they name.

A yes to the fix phase allows edits for those findings. It does not allow commit, push or delete; each needs its own yes.

The limit holds for this audit request. If a later audit is asked for, it is read-only again unless the person says otherwise.

## Why

"Check this" is often asked over uncommitted or live work. A quiet fix mixes the auditor's edits into it, hides the fault that was to be judged, and takes away the person's choice of what to fix and when.

## Exceptions

- A request that says to audit and fix covers both, within the scope named. Report the findings before editing.
- A live leak or ongoing data loss: say so at once. The person still decides what is done.
- A report file is written only when asked for.
