---
name: postgres-cheatsheet
description: "Use when picking a PostgreSQL index or column type, paging a big table, building a job queue, reading a plan, or asking whether a schema change blocks traffic. A look-up card."
---
# PostgreSQL card

Look-up only. Lock behaviour and column names depend on the server version: check yours (lock facts checked on 2026-12-24 against version 19 docs).

## Index chooser

| Need | Index |
|---|---|
| equality, range, sort on a plain value | B-tree |
| containment on `jsonb` or arrays, full-text match | GIN |
| very large table, range filter on a column that follows insert order | BRIN (useless if physical order does not follow it) |
| only some rows are ever queried | partial index; the query condition must imply the index condition |
| a few extra columns read back | `INCLUDE` columns; skipping the table also needs a current visibility map |

- Composite order: equality columns first, then the one range or sort column. The index is mainly useful from its leading columns.
- Foreign key columns get no index by themselves. Add one when you join on it or delete or update parents.
- A function or cast on the column bypasses a plain index: use an expression index or rewrite. A leading wildcard cannot use a B-tree.

## Column types

| Data | Type |
|---|---|
| identity key | `bigint`, not `int` |
| UUID key | a time-ordered one; random keys hurt index locality |
| string | `text`, plus a `CHECK` when a length rule is real |
| moment in time | `timestamptz` |
| money | `numeric` or integer minor units, never floating point |
| flag | `boolean` |

## Query patterns

Upsert needs a unique constraint or index to conflict on:

```sql
INSERT INTO item (sku, qty) VALUES ($1, $2)
ON CONFLICT (sku) DO UPDATE SET qty = EXCLUDED.qty;
```

Keyset pagination keeps cost flat at any depth but cannot jump to page N. Add a unique tie-breaker and index in the same order:

```sql
SELECT id, created_at FROM item
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC LIMIT 50;
```

Job queue, claim one row in one statement:

```sql
UPDATE job SET state = 'running', claimed_at = now(), attempts = attempts + 1
WHERE id = (SELECT id FROM job WHERE state = 'pending'
            ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING *;
```

It also needs a reaper for rows stuck in `running`, an attempts cap, a partial index on pending rows and handlers safe to run twice.

Row level security: wrap a function call as `(SELECT fn())` so it runs once, which works only when it does not depend on row columns. Index the policy column.

## Reading a plan

- `EXPLAIN (ANALYZE, BUFFERS)` really runs the statement. For a write, run it inside a transaction and roll back, on a copy.
- Time and rows are per loop: multiply by loops.
- The plan is a tree: indented child nodes feed the node above.

| Node | What it does |
|---|---|
| `Seq Scan` | reads the whole table |
| `Index Scan` | walks an index and fetches matching rows from the table |
| `Index Only Scan` | answers from the index; `Heap Fetches` counts visits to the table |
| `Bitmap Index Scan`, `Bitmap Heap Scan` | collects row locations from an index, then reads those pages in table order |
| `Nested Loop` | runs the inner side once per outer row |
| `Hash Join` | builds a hash table from one input and probes it with the other |
| `Merge Join` | walks two inputs sorted on the join key |

| Sign | Likely cause |
|---|---|
| estimated and actual rows far apart | stale or thin statistics |
| many rows removed by filter | missing or wrong index |
| many buffers read, few hit | heavy disk work |
| sequential scan | correct for small tables or when most rows match |

## Lock levels

| Change | Blocks | Safer form |
|---|---|---|
| `CREATE INDEX` | writes | `CONCURRENTLY`: no transaction block, not on a partitioned parent |
| `ADD FOREIGN KEY` | writes, on both tables | add `NOT VALID`, then `VALIDATE CONSTRAINT` |
| `ADD CHECK` | reads and writes while it scans | the same two steps |
| `SET NOT NULL` | reads and writes while it scans | a validated `CHECK (col IS NOT NULL)` first, so the scan is skipped |
| `ADD COLUMN` | reads and writes, briefly; a volatile default rewrites the table under that lock | add it with no default, set the default, backfill in batches |
| change a column type | reads and writes, usually for a full rewrite | a new column and a backfill |

- A failed concurrent build leaves an invalid index that still costs writes. Find it (`pg_index.indisvalid` is false), drop it, retry.
- The trap: a strong lock that is waiting queues every later query behind it. Set `lock_timeout` and retry; also set statement and idle-in-transaction timeouts.

## Diagnostics

- `pg_stat_statements` (an extension that must be loaded): sort by total time, not only mean, and read call counts.
- `pg_stat_user_tables`: dead tuples and last vacuum, when you suspect bloat.
- Unindexed foreign keys: list foreign keys with no index whose leading columns match. A check that accepts the column anywhere in an index falsely reassures.

Do not copy server-wide settings from a template; they fit no particular machine.
