---
name: helper-surface-map
description: "Use when duplicate functions pile up, say for formatting a date, or wrappers and clients get rebuilt as their authors missed the existing ones. Lists what to call, and in which module."
---
# Helper surface map

A table of the helpers this repository already has, so nobody writes a second one. Fill it once, keep it in the project instruction file (find that file first and add to it), and read it at the start of each task.

Survey before filling, about a minute: list the shared folders (library, utils, helpers, hooks, services, shared components, backend utility modules), read the instruction and contribution files for required or banned helpers, and open one neighbouring file that does a similar job.

## Fill in

- {helper}: the function, component or module name found by searching
- {path}: the file that defines it
- {why}: what goes wrong if someone hand-rolls it
- {date}: when a search last confirmed it
- {search term}: what to search for to find it again

Record only what the search showed. A concern with no helper says "none yet". Keep only concerns that recur, not every function.

## Skeleton

```markdown
## Helpers to reuse
| Concern | Helper | Where | Do not hand-roll because | Checked |
|---|---|---|---|---|
| Client role or permission check | {helper} | {path} | {why} | {date} |
| Debounced value | {helper} | {path} | {why} | {date} |
| Date parsing and formatting | {helper} | {path} | {why} | {date} |
| API client: auth, base address, errors | {helper} | {path} | {why} | {date} |
| File export | {helper} | {path} | {why} | {date} |
| Select or dropdown | {helper} | {path} | {why} | {date} |
| Toast or banner for errors and notices | {helper} | {path} | {why} | {date} |
| Cache invalidation | {helper} | {path} | {why} | {date} |
| Server permission gate | {helper} | {path} | {why} | {date} |
| Pagination or list response shape | {helper} | {path} | {why} | {date} |

Find again:
- Client role or permission check: {search term}
- (one line per filled row)
```

## Keeping it true

- Before relying on an old row, search again and update the date. Delete rows whose helper is gone: a stale path quoted with confidence is worse than none.
- Add the row in the same change that adds a shared helper.
- When two helpers cover one concern, record the preferred one and note the other. If no file says which is preferred, ask.
