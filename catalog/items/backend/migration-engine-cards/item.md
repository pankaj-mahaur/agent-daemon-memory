---
name: migration-engine-cards
description: "Use when a migration touches a specific database engine or migration tool. A card for each: head and apply commands, lock behaviour, idempotency guard and the known trap."
---
# Migration engine cards

Read the shared rules, then only the card you need. Behaviour depends on the version: check yours against the vendor's page.

PostgreSQL, MySQL and SQLite facts were checked on 2026-12-26 against the pages under Sources. The MariaDB notes and the Prisma, Drizzle, Kysely, Django and Alembic cards are unchecked: confirm them in the vendor's documentation before use.

## Shared rules

- Find the head from the tool or the migration folder, never from memory.
- Learn how the runner wraps a file: transaction, order, checksum.
- Never edit an applied migration.
- Do not assume DDL is transactional.

## SQLite

- **Head:** the migration folder and the runner's tracking table.
- **Create and apply:** set by the runner.
- **Roll back:** a new forward file.
- **Guard:** `ADD COLUMN` has no `IF NOT EXISTS`; read `PRAGMA table_info(t)` first.
- **Add column:** no `PRIMARY KEY` or `UNIQUE`; `NOT NULL` needs a non-null default; no `CURRENT_TIMESTAMP` or expression default; with foreign keys on, a `REFERENCES` column must default to null.
- **Drop column:** fails for key, unique, indexed or referenced columns.
- **Rebuild for other changes:** take a backup, then: foreign keys off, begin, save indexes, triggers and views, create the new table, copy, drop the old one, rename the new one, recreate, foreign key check, commit, foreign keys on. Do not rename the old table first.
- **Foreign key switch:** `PRAGMA foreign_keys` does nothing inside an open transaction, so dropping the old table can then cascade-delete child rows. In a runner that wraps the file, switch it off on the runner's connection before the transaction starts, and read it back.
- **Lock:** one writer at a time. Leave the journal mode as the project set it.
- **Trap:** a runner that puts the file and its tracking row in one transaction rolls both back on a duplicate column, so the file reruns at every start and the service loops.
- **Do not trust:** `IF NOT EXISTS` habits from other engines.

## PostgreSQL

- **Head:** the migration folder and the tool's tracking table.
- **Create and apply:** set by the tool.
- **Roll back:** set by the tool; without a down step, a new forward file.
- **Lock:** `ALTER TABLE` takes `ACCESS EXCLUSIVE` unless the subform says otherwise.
- **Add column:** a non-volatile default does not rewrite the table (version 11 on). A volatile default, stored generated or identity column does.
- **Index:** `CREATE INDEX CONCURRENTLY` does not block writes, cannot run in a transaction block (so not in a wrapped runner) and is not supported directly on a partitioned table.
- **Failed concurrent index:** it stays `INVALID` and still costs writes; a unique one still enforces. Find it in `pg_index` where `indisvalid` is false, then drop it concurrently and retry, or reindex concurrently (version 12 on).
- **Constraints:** add a foreign key or check `NOT VALID`, then `VALIDATE CONSTRAINT`, which locks less. From version 12, `SET NOT NULL` skips the scan when a valid check already proves it.
- **Guard:** `IF NOT EXISTS`, which does not compare the existing definition.
- **Backfill:** in batches, in separate transactions, apart from the schema change.
- **Trap:** "the index exists, so it is usable".

## MySQL and MariaDB

- **Head:** the migration folder and the tool's tracking table.
- **Create and apply:** set by the tool.
- **Roll back:** a new forward file.
- **Half applied:** DDL commits implicitly. One change per file.
- **Guard:** `information_schema` lookups before each change.
- **Add column:** `INSTANT` by default on MySQL 8.4 (not for auto-increment), with a limit on repeated instant changes. MariaDB has instant add too, with its own rules.
- **Lock and other DDL:** a secondary index builds in place with reads and writes continuing. A column type change copies the table and blocks writes. `CONVERT TO CHARACTER SET` rewrites every text column and blocks writes. To change one column, `MODIFY` it and restate the full definition from `SHOW CREATE TABLE` (type, character set, collation, null rule, default, comment): what you leave out is dropped. Both forms can copy the table and block writes.
- **Collation:** join keys need the same character set and collation, or the join errors or skips the index. Assert the collation, not just that the column exists.
- **Enum:** write members by name. An unquoted number is an index, and so is a numeric string that matches no member.
- **Trap:** without strict mode an invalid value becomes an empty string. Compare `sql_mode` between your machine and production.
- **Also:** `LAST_INSERT_ID()` is per connection and gives the first id of a multi-row insert. Truncate text by characters, not bytes. Unsigned subtraction can error.
- **Verify scripts:** raise `SIGNAL SQLSTATE '45000'` so they exit non-zero; after an update compare the affected row count.
- **Do not trust:** success on a non-strict local server.

## Prisma

- **Head:** the migrations folder.
- **Create:** `prisma migrate dev --name x`; `--create-only` writes the file without applying it, so you can edit the SQL.
- **Apply:** `prisma migrate deploy` in production, then `prisma generate`. `migrate reset` is for disposable data only.
- **Roll back:** a new forward migration.
- **Lock:** set by the engine; see its card.
- **Guard:** the migration history; add one to hand-written SQL.
- **Concurrent index:** on PostgreSQL, keep it as the only statement in its own migration file. Several statements can run as one implicit transaction, where it fails.
- **Failed migration:** it blocks later deploys. Fix the database, then `migrate resolve --rolled-back name` and rerun, or `--applied name` if you finished it by hand.
- **Trap:** `resolve` changes only the history. Check the effects exist first.

## Drizzle

- **Head:** the migration folder and the history in the database.
- **Create:** `drizzle-kit generate`.
- **Apply:** `drizzle-kit migrate`, which applies what the history does not list.
- **Roll back:** a new forward migration.
- **Lock:** set by the engine; see its card.
- **Guard:** the history; add one to hand-written SQL.
- **Trap:** `drizzle-kit push` changes the schema with no migration file: use it for prototyping only. Read generated SQL for a rename before you apply it.

## Kysely

The CLI is the optional `kysely-ctl` package.

```text
kysely migrate list
kysely migrate make name
kysely migrate latest
kysely migrate down
```

- **Head:** `list`.
- **Create:** `make`.
- **Apply:** `latest`.
- **Roll back:** `down`. It can lose data: try it on a copy first.
- **Lock:** it takes a database lock, so several instances may call it. Table locks come from the engine.
- **Guard:** the history; add one to hand-written SQL.
- **Order:** by name. `allowUnorderedMigrations` is off by default; turn it on only if you accept late arrivals.
- **Types:** type `db` as `Kysely<any>`, never your current database interface: a migration stays frozen in time.
- **Trap:** `migrateToLatest` returns an error and results instead of throwing. Check both and exit non-zero.

## Django

Head (what is applied):

```text
manage.py showmigrations
```

Create (`--empty` for custom SQL):

```text
manage.py makemigrations app
manage.py makemigrations --empty app
```

Read the SQL:

```text
manage.py sqlmigrate app name
```

Apply:

```text
manage.py migrate
```

Roll back. This can drop columns and their data: try it on a copy first.

```text
manage.py migrate app previous_name
```

- **Lock:** set by the engine; read the SQL and see its card.
- **Guard:** none built into the operations; the history skips applied migrations.
- **Concurrent index on PostgreSQL:** `AddIndexConcurrently` with `atomic = False`.
- **Remove a field in two deploys:** first make the column nullable or give it a database default, or inserts from the new code can fail. Then a state-only removal with `SeparateDatabaseAndState`, and later drop the column.
- **Data steps:** `RunPython` with `apps.get_model`, in batches, apart from schema changes.
- **Trap:** a generated rename or removal you have not read.

## Alembic

```text
alembic current
alembic heads
alembic revision -m "message"
alembic upgrade head
alembic downgrade -1
```

- **Head:** `current` and `heads`. Two heads mean branches to merge.
- **Create:** `revision`.
- **Apply:** `upgrade head`.
- **Roll back:** `downgrade -1`. It can lose data: try it on a copy first.
- **Lock:** set by the engine; see its card.
- **Guard:** look the column up with `inspect(op.get_bind())` before `add_column`.
- **Concurrent index:** inside `op.get_context().autocommit_block()`. It commits the work before it, so also set `transaction_per_migration`.
- **Trap:** autogenerate on renames writes a drop and an add, which loses the data.

## Sources

```print
https://www.postgresql.org/docs/current/
https://dev.mysql.com/doc/refman/8.4/en/
https://www.sqlite.org/lang_altertable.html
```
