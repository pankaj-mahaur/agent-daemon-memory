---
name: data-model-design
description: "Use when designing tables, relationships and storage for a new feature or app before writing code. Keys, ownership, unique and foreign key constraints against duplicate or orphaned records, indexes."
---
# Data model design

Design from the queries. List every read and write first, each with its filter and sort.

## Keys and ownership

- Use a 64-bit integer or a time-ordered identifier. Random identifiers as a clustered key scatter inserts.
- Put a unique constraint on every natural key.
- Every table holding user data has an owner column, so access checks, export and deletion can find the rows. Add the table wherever user data is listed for export and deletion.

## Types

| Value | Use | Avoid |
|---|---|---|
| Money | integer minor units or exact decimal, with a currency | floating point |
| Instant | UTC in a timezone-aware type | local time without zone |
| Yes or no | boolean | strings or codes |
| Small stable set | database enum | free text |
| Set that changes, has attributes or is edited by people | lookup table | enum |

In PostgreSQL prefer `text` to an arbitrary length cap; add a check when a limit is a real rule.

## Constraints

- Not null by default. A nullable owner column is a hole in access checks.
- Foreign keys, and checks for rules such as a non-negative amount.
- Index foreign key columns that are joined or cascaded. PostgreSQL does not do it for you.

## Soft delete

Use it only when restore or audit is really needed. Then every query must exclude deleted rows, and unique constraints must too (a partial unique index where supported), or a deleted value blocks creating it again. Otherwise delete for real.

## JSON columns

For opaque payloads only. A field you filter, sort or join on gets its own column.

## Indexes

- Add an index only if you can name the query it serves. Each one slows writes.
- In a composite index put equality columns first, then the range column.
- A partial index suits a small hot subset; a covering index can avoid reading the table.

## Existing rows

Before the migration, state what each new column holds for old rows: a default, a backfill, or nullable now and tightened later.

## Document and search stores

- Upsert on a stable key, so retries are safe.
- Retry only the expected write-then-read race (not found just after create), never every error.
- Schema scripts only add, and refuse destructive flags.
- Keep read-only and admin keys separate.
- A summary count shown beside filters must not apply the filters that narrow the table.

## Done

Each table has keys, an owner, types, constraints, a named query for every index, and a sentence about existing rows.
