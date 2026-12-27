---
name: ui-states-checklist
description: "Use when building or reviewing a screen that loads or saves data and only the happy path works: what to show while loading, when empty, on errors, offline or without permission, and how to test it."
---
# UI states checklist

Walk this for every region that reads or writes. Mark a state that cannot happen, with why.

## States

| State | User sees | Announced | Force it | Wrong |
|---|---|---|---|---|
| Loading | Placeholder shaped like the content, no jump; a long wait says so and can end | Busy, once | Throttle the network | Endless spinner, no timeout |
| Empty, first use | What goes here and the one action | The message | New account | A blank area |
| Empty, filtered | No matches, and clear filter | Result count | Search nonsense | First-use text |
| Not enough data yet | What is still being collected | The message | Account with little history | A chart of zeros |
| Error | What failed, what to do, retry, shown next to the item or field that failed; typed input kept | Error text | Fail the response | Toast only, form cleared |
| Partial | Arrived parts, missing ones marked | The missing part | Fail one of several calls | Whole page blank |
| Stale or cached | That it is old, and from when | With the content | Load, change elsewhere, reopen | Edit form filled from cache |
| Offline | What works, what is queued | Once on change | Offline switch | Looks saved, is lost |
| Permission or consent off | Why, and a way forward or an honest dead end | The message | Deny it | Shown as empty |
| Extremes | Long words, many rows, 0, 1, huge numbers, text at 200 percent | As normal | Seed such data | Clipped text; a length guide that blocks saving |
| Writing | Button names the action, cannot fire twice | Result once | Slow response, double click | Duplicate record |
| Success and leaving | Result named; unsaved work protected; risky action confirms with the safe choice focused | Status once | Navigate away mid-edit | Silent loss |

## Across all states

- Move focus somewhere sensible when content is replaced or removed.
- Use one polite live region that announces a finished result once. Do not announce streamed text piece by piece.
- Never signal by colour or icon alone.
- Placeholders respect reduced motion.
- Check both themes and a narrow phone width.
- Empty must never show while still loading.

## Roles that cannot edit

| Check | Pass |
|---|---|
| Control | Looks disabled and its write does nothing |
| Hidden control | Sends nothing, including by autosave |
| Refused write | Leaves the unsaved queue with a message |
| Banner | Promises no action this role cannot see |
| Read-only view | Writes nothing on open |

Sign in as the restricted role to test these.

## Evidence

Force each state and look at it. A branch in the code is not proof: report a state you did not see as not checked. Remove any demo data used to force it.
