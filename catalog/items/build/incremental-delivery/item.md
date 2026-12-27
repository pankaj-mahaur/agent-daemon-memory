---
name: incremental-delivery
description: "Use when a big feature or migration should ship in small pieces, not one risky release at the end. Plans thin usable slices that each merge, reach production and get feedback early."
---
# Incremental delivery

Small slices surface integration problems while they are still small.

## When to use

- One change would be too big to review, or a branch has lived for weeks.
- The user asks how to split a feature into shippable increments.

## Not for

- A research or phase plan where nothing ships.
- Merging a branch or resolving conflicts.

## Steps

1. Write the slice list first: numbered, one line each, what it delivers and how it is checked. Revise it after every merge.
2. Cut vertically: each slice goes through the layers it needs (data, server, screen, check). "All tables, then all endpoints, then all screens" gives nothing that works until the end.
3. Pick a cut:
   - happy path first, then validation, duplicates, concurrency
   - one operation at a time: list, create, update, delete
   - one audience at a time
   - data model first, only when the data is new and something, at least tests, uses it
4. Test each description: one sentence without "and". The slice merges without the next one, leaves current behaviour intact, is used by something, and can be reviewed in about 30 minutes.
5. Make the first slice tiny (one migration and model, one endpoint, or one static component) to prove the path end to end.
6. Data changes come first and only add. A new column gets its writer in the same slice, and a written backfill step for old rows.
7. Use a flag only when a visible change is incomplete or goes out gradually, not for internal, compatible or bug-fix work. Check it where the paths diverge, in two or three places; past five, move the new path into its own module. Give it a removal date when you create it, and within about two weeks of full rollout delete the check, the old path and the flag.
8. Merge at least daily. A slice that cannot merge in about a day is too large, or its internal part merges behind the flag. Refresh from the default branch daily and before merging, by the repository's own rule (rebase or merge); shared history stays as it is.
9. Before each merge: the slice's own tests exist, and the project's build and full checks pass on the slice brought up to date with the default branch. No debug code or half-built path remains, and the list is updated.
10. After the merge, confirm that the default branch builds, passes and can be deployed before you start the next slice.

Push and merge only as the user's rules allow.

## Stops

- The default branch would not build, pass its tests and be deployable after this merge: the cut is wrong, so re-cut.
- A slice needs a destructive data change: plan it as its own step with a restore path and get the user's decision.

## Done means

- Every slice is merged, each left the default branch deployable, and every flag is removed or has a date.

## Failure modes

- "I will split it later": pulling slices out of a large branch is far harder than cutting first.
- Two slices that only work together are one slice with two names.
- A first slice with no tests leaves nothing to catch a later slice breaking it.
- An unused table, endpoint or component is dead code, not progress.
