# Tune-up report

Read when: you write the report, or someone asks for the result of a cleanup on one page.

The reader should be able to accept or refuse each action from this page without opening any file. Nothing listed as an action has been done yet.

## Fill in

- Date from the system clock; the previous report's path, or none.
- Scope: folders looked at, folders missing, full pass or changes since the last one. Steps: those run, and each skipped one with its reason.
- Footprint: measured the project's own way. A value nobody measured is written "not measured". Always-on lines are those loaded in every session, such as instruction files and rules without a path filter.
- Expected: the measured value with the listed actions applied, worked out from the items they touch, or "not known". Once accepted actions are done, measure again and replace it.
- Budget: the project's limit, if it has one.
- Pairs: the overlapping items, and which one should hold the topic.
- Call: keep, change, remove or merge. The reason states what was seen and what follows: why it stays, which part to edit, what serves the need once it is gone, or what moves into which item. A bare label is not a reason.
- Actions: at most five, best first. Evidence is a score, a count or a finding with its path, plus what refers to the item. Each removal, merge or archive waits for a yes.
- Parked: seen, not acted on, and why.

## Skeleton

```markdown
# Tune-up [date]
Scope: [scope]. Previous report: [path]. Steps: [steps]

| Footprint | Before | After (expected) | Budget |
|---|---|---|---|
| Generated skill listing, characters | | | |
| New skills this week | | | |
| Project and user skills | | | |
| Instruction file, lines | | | |
| Always-on rule lines | | | |

| Pair | Measure | Shared | Should hold it |
|---|---|---|---|
| | | | |

| Item | Call | Reason |
|---|---|---|
| | | |

| # | Action | Evidence | Gain | Accepted |
|---|---|---|---|---|
| 1 | | | | |

Parked: [item]: [why]
```

When there is nothing to change, send only this:

```markdown
# Tune-up [date]
Scope: [scope]
Footprint: [number] characters, [number] instruction lines
No change proposed: [why]
```
