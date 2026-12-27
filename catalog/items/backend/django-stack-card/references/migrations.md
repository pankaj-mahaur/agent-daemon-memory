# Migrations

Read when: you change a model, write a data migration or ship a schema change.

## Files

- Commit each migration with its model change. Read the generated file, and use `sqlmigrate` to see the SQL it will run.
- Do not edit or delete a migration that has run in a shared environment. Add a new one.
- Two branches that each add a migration to one app conflict. `makemigrations --merge` joins them; check that their operations do not clash.
- A renamed field or model can be generated as a remove plus an add, which loses the data. Check that the file says rename.

## Data migrations

- Use `RunPython` and get models through `apps.get_model`. A direct import breaks once the model changes later.
- Historical models do not have your custom methods, including a custom `save()`.
- Give a reverse function, or `RunPython.noop` when going back needs no work. Without one the migration cannot be unapplied.
- Keep data changes apart from schema changes, and run large backfills in batches.

## Live tables

- Old code still runs during a rolling deploy. Add first, deploy code that works with both shapes, backfill, and remove in a later release.
- A unique non-null field on a table with rows takes three migrations: add it nullable, fill it, then make it unique and required.
- On PostgreSQL, `AddIndexConcurrently` builds an index without blocking writes. The migration needs `atomic = False`.
