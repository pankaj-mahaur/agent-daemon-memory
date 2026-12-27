---
name: wave-dispatch
description: "Use when you are about to launch several agents or background workers. A fill-in sheet gives each one a task and the files only it writes, plus check-in time and merge order."
---
# Wave dispatch

One sheet per wave. Fill it before any worker starts, and launch only when every row is complete.

## Fill in

- {wave}: wave number and its goal in one line
- {base}: the commit every unit starts from
- {unit}: short name of one piece of work
- {owned}: the exact files or folders only this unit writes. "The API" is not an entry
- {shared}: files this unit needs that another unit or the integrator also touches, or "none"
- {tier}: the model or effort level. Raise it for design choices and risky data changes, lower it for mechanical edits
- {order}: merge position. Units that others import go first
- {done when}: the observable condition that finishes the unit
- {shared owner}: the single person or agent who edits lock files, registries, route lists and other shared files
- {time cap}: when to check a silent unit
- {check}: the command that checks one unit
- {consumer build}: the command that builds what imports the units

## Skeleton

```text
# Wave {wave}
Base: {base}
Shared files, edited by {shared owner} only: {shared}
Time cap: {time cap}

| Order | Unit | Owns | Conflict surface | Tier | Done when |
|---|---|---|---|---|---|
| {order} | {unit} | {owned} | {shared} | {tier} | {done when} |

Before launch
- [ ] No path appears in two Owns cells, folders included
- [ ] Every conflict has a named owner or a later wave
- [ ] No unit installs, commits or pushes; each leaves its changes

Integrate ({shared owner})
- [ ] Install dependencies once
- [ ] In Order: apply one unit's changes, run {check}, commit
- [ ] Then {consumer build}
- [ ] A failure is fixed here, sent back or re-planned
```

## Close

Fill this as results return. A result nobody checked is not verified.

```text
| Unit | Result | Verified how | Discarded |
|---|---|---|---|
| {unit} | | | |
```

The trap that costs most is the append-only list (flags, routes, exports, config keys). Two units each add a line, both look independent, and the merge either conflicts or silently keeps the wrong order. Put every such list in the shared line.
