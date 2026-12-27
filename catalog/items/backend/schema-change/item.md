---
name: schema-change
description: "Use when you need to write a migration that adds, renames or drops a database column or table, or fix one that failed part way. Fresh, upgraded and half-applied databases end up the same."
---

# Schema change

The same migration files must give the same schema on a fresh database, an upgraded one, the CI one and production, and survive a second run.

## When to use

- A migration is being added or edited, or a column or table is added, renamed, retyped or dropped.
- Database start-up code changes, or a migration failed part way.

## Not for

- Rewriting many existing rows: that is a backfill with its own checkpoints.
- A service already in a restart loop on one migration.
- Seeding sample rows.
- A migration that ran without errors when you doubt the data is right: that is the data and migration traps checklist.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | standard |
| scope | one schema change |
| roles | none |
| gate | per-action for destructive or production steps |
| isolation | a scratch or copied database |

Also settle: {test command} and {deploy target}.

1. Read the project's notes on engine, migration runner, folder, apply and backup commands. If there are none, find these facts and offer to record them.
2. Fetch the shared branch, then read the current head from the folder or the tool's status command, never from memory, so two changes do not take one number.
3. Read the runner: how it orders files, whether a file runs in one transaction, whether it stores checksums, when it records a file as applied, and whether it runs at application start or as a deploy step.
4. Classify the change: additive, tightening, destructive, rename or retype. Read the types, API descriptions and clients that must change with it.
5. Write the rollback note before the migration: a down script, or "restore the backup taken before it". A down script that loses data is not a rollback. Shared environments only move forward.
6. Add a new file in the existing naming pattern. Never edit a shipped one, not even a typo, and never fill a numbering gap.
7. Stay compatible with code that is still running. Release N adds the new column or table; code writes both and reads new with a fallback; backfill. Drop the old one in a later migration, after a deploy and after you confirm no reader is left (installed mobile builds can live for months). Never rename or drop in one step. For NOT NULL or a narrower type, fix the data first, then enforce.
8. Make it re-runnable where the engine allows: `IF NOT EXISTS`, or a catalog check in code. Then assert the property you need (type, collation, default), because an existing column is left as it is.
9. On filled tables, check the lock the statement takes (see the decision table).
10. Add an index only for a slow query you can name. Move more than a small set of rows in a separate, batched, resumable step.
11. Before anything destructive, take a backup, check that the file exists and has a plausible size, and know the restore command. Copying production data needs the user's permission, and the copy is sensitive.
12. Print or dry-run the SQL if the tool can, and read every statement.
13. Run the three-state check in the verification reference.
14. Regenerate types and clients, run the type build and {test command}, and search for the table and column name in string queries the type checker cannot see.
15. Call the affected endpoints and compare responses with the types field by field.
16. Roll out to {deploy target}: one job applies the migration (not every app instance), before the code that reads the new column. Check the column and the tracking table in the database you meant to reach, then read the logs.

For a new table or enum value, also update inferred types, public response shapes, every list that mirrors the enum, and any registry of tables that hold user data.

Read when: you are choosing between rollback and forward fix, or a statement may lock a big table: `references/decision-table.md`.

Read when: you are about to verify a migration: `references/verification-trio.md`.

### Project add-on

Optional. Keep local rules, such as naming conventions or release windows, in the project, with a date to revisit them.

## Stops

Ask the user first before:

- dropping, renaming or retyping a column, table or constraint;
- changing an API response shape when clients must stay in step, even by adding a field;
- running a migration by hand on production, or dumping production data.

## Done means

- Fresh, upgraded and half-applied runs give the same schema, and a second run changes nothing.
- The rollback note, types and clients are committed with the migration. Check that no ignore rule hid the tool's journal or metadata files.
- Lessons went to wrap-up.

## Failure modes

- Rerun loop: some statements applied, the file not recorded, every restart fails on "already exists". Leave the file alone. Read the live schema, back up, run only what is missing, and record the file as applied only when all its effects are present.
- The migration tool does not load the environment file the way the app does: load it in the tool's config.
- A tunnel to a remote database collides with a local one: use a non-default port and check which database answers.
- A new NOT NULL column that old writers omit: give it a default and keep it until every writer sets it.
- A local stand-in engine accepts or rejects things production does not. It proves structure only.
