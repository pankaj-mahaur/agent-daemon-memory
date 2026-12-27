# Schema change decisions

Read when: choosing rollback or forward fix, or a statement may lock or rewrite a large table.

| Situation | Choose |
|---|---|
| Not applied anywhere shared | edit or replace the file |
| Applied in any shared environment | new forward migration |
| Applied, data was destroyed | restore from backup, or repair forward |
| Few rows to fill | in the migration |
| Many rows | separate batched backfill |

Engine notes (check the docs for your version):

- PostgreSQL: `CREATE INDEX CONCURRENTLY` cannot run inside a transaction, so turn the runner's wrapping off. A failed build leaves an invalid index: drop it and build again.
- PostgreSQL: add a foreign key or check as `NOT VALID`, then `VALIDATE CONSTRAINT` as a second step.
- PostgreSQL: a column with a constant default does not rewrite the table; a volatile default does.
- MySQL and MariaDB: request the online algorithm and no lock explicitly, so the statement fails instead of blocking. Changing a column's data type needs a table copy.
- SQLite: no `ADD COLUMN IF NOT EXISTS`, and ALTER is limited. Many changes need the table rebuilt. One column change per file keeps reruns easy.

SQLite rebuild, in this order (the ALTER TABLE page of its documentation):

1. Turn foreign key enforcement off before the transaction starts (it cannot be changed inside one), or the drop can cascade into child tables.
2. Begin, note the indexes, triggers and views, create the new table under a temporary name and copy the rows.
3. Drop the old table, then rename the new one. Never rename the old table first: references can follow it.
4. Recreate the indexes, triggers and views, run `PRAGMA foreign_key_check`, commit only if it is clean, then turn enforcement back on.

Adding NOT NULL to an existing column, after the nulls are fixed:

- PostgreSQL: a plain `SET NOT NULL` scans the table under a lock that blocks reads and writes. Add `CHECK (column IS NOT NULL)` as `NOT VALID`, validate it, then `SET NOT NULL`, which can use the valid check to skip the scan (confirm for your version), then drop the check.
- MySQL and MariaDB: it means restating the column definition and can rebuild the table; keep strict mode on so nulls fail the statement.
- SQLite: 3.53.0 and later have `ALTER COLUMN ... SET NOT NULL`; on older versions use the rebuild above.
