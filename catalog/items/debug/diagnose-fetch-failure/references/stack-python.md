# Migration state: Alembic and Django

Read when: the server error names a missing or already existing table or column.

Work on a local or disposable database. Back it up before changing migration state.

## Alembic

```text
alembic current
alembic heads
alembic upgrade head
```

`current` behind `heads` means migrations are pending. If the upgrade fails because an object already exists, some change was applied outside Alembic. Inspect the actual tables and columns, find the last revision whose changes are all present, run `alembic stamp <revision>`, then upgrade. `stamp` records a revision without running it, so stamping too far silently skips schema changes.

## Django

```text
python manage.py showmigrations
python manage.py migrate
```

`--fake` records a migration without running it; use it only after checking the schema already matches.

## Inspection scripts

Use a short one-off script with a synchronous driver to list tables and columns; it avoids event loop problems and leaves output you can paste.
