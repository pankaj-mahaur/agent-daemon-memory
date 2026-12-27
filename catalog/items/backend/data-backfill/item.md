---
name: data-backfill
description: "Use when old records in a database need a value filled in, fixed, converted or copied, and a one-shot script or UPDATE would lock the table or die halfway. Batches, dry run, resume, verify."
---
# Data backfill

Change existing rows as its own step, apart from the schema migration, in batches that can stop and resume.

## When to use

- A new column needs values for old rows, or many rows must be rewritten or moved.

## Not for

- A few reference rows that ship with one schema migration.
- A schema change with no rows to rewrite (that is a schema change), or testing a backup.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | standard |
| scope | task |
| roles | none |
| gate | per-action |
| isolation | branch or staging copy |

Also settle: table and row condition, batch size and pause, checkpoint key, stop limits, dry-run copy.

1. Order the releases. Add the column nullable when the job finds rows by NULL. If it needs a default, find rows by comparing with the default or the source value, or by key range alone when writing a row again is harmless. Backfill on its own. Add not-null and other constraints only after verifying. Drop the old column in a later release, when nothing reads or writes it. Never edit an applied migration; fix forward.
2. Ship application code that writes the new shape for new and changed rows before starting. Otherwise the backfill never catches up.
3. Count the rows that match and record it. Before the first run the count must not be zero: check the condition. Take a backup, or save old values if you overwrite them.
4. Write the rollback for the rows the backfill changed, and only those: log their keys per batch, or save old values, and undo a row only while it still holds the backfilled value. Never clear the whole column once the application writes it. If it cannot be undone, say so and name the restore path.
5. Write the job resumable and safe to run twice: walk a key range and store the last finished key, or select only rows still needing work. One commit per batch, with the checkpoint saved in the same transaction. Put the old-state condition in the update itself, so a value the application changed meanwhile survives.

```text
UPDATE {table} SET {new} = {expression}
WHERE id > {last id} AND id <= {next id} AND {new} IS NULL;
```

A rewrite in place needs a condition that is false once the row is done (old value, version or done marker), such as `SET amount = amount * 100, unit = 'cents' WHERE unit = 'whole'` within the key range.

6. Start at 10,000 rows per batch, fewer for wide or busy tables, with a pause so replicas and other writers catch up.
7. Dry run on a copy of production-sized data. Measure time per batch, lock waits, replication lag and load, and estimate the total. A pass on 100 rows says nothing about 10 million.
8. State the stop limits, show the estimate and get approval. Then run, logging each batch.
9. Verify: remaining rows are zero or explained, the total row count changed only as expected, a sample holds correct values. Compare with your earlier count, not a number typed into the script. A second run changes nothing.

## Stops

- Errors, lag or lock waits pass the stated limit: stop, keep the checkpoint, report.
- The dry run or the matching count is far from what was expected: ask before going on.
- No backup and no saved old values for an overwrite: do not run.

## Done means

- Remaining count, row count and sample checks are recorded.
- A rerun updates zero rows.
- The later constraint or column removal is scheduled, not forgotten.
- Lessons went to wrap-up.

## Failure modes

- One update over the whole table: long locks and one huge transaction.
- A NULL source gives a NULL result, so "new value is empty" picks the same rows forever. Use a key checkpoint or exclude them.
- Workers that skip locked rows (`FOR UPDATE SKIP LOCKED` in PostgreSQL) can get an empty batch while rows remain locked. Recount before declaring done.
- A commit inside a database procedure block fails when the migration runner wraps the file in a transaction. Run it as a script, or turn the wrapping off.
- An index for the filter built on a live table can block writes. Use the non-blocking build, which cannot run inside a transaction either.
