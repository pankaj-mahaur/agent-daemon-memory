# Content type runbook

Read when: you create a content type or cannot say how one is edited.

## One page per type

- Stored shape: how a record looks at rest.
- Edit path: who changes it, through which route.
- Rules: what is checked, and at which point.
- Served shape: what readers receive.
- Seeding: how initial data gets in, and whether a rerun or another order destroys edits.
- Change recipe: the steps to alter the type.
- Refresh: pages and caches each kind of write must rebuild.
- Open decisions that wait for the user.

## If it has drafts

- Publishing appends a version and the latest one is served; older ones stay.
- Guard saves against stale editors: write only when the revision read earlier (live id and draft version) still matches, in a single operation.
- Find out whether omitting a list from a request wipes it.
