---
name: backup-restore-drill
description: "Use when a backup has to be proven usable: before trusting it, on a regular drill, or after the backup job changed. A checklist that restores into a scratch target and compares the data."
---
# Backup restore drill

Read when: you have backups and have not watched one restore.

## Before you restore

- [ ] The scratch target is a separate server or instance, with no credentials for the live one. A new database name on the live server is not enough.
- [ ] A dump can name its own destination. Search it for `CREATE DATABASE`, `USE` (MySQL) and `\connect` (PostgreSQL plain SQL); with `pg_restore --create` the name inside the archive wins over the one you pass.
- [ ] The file is not near empty and is in its usual size range. Verify a stored checksum, and list the contents where the tool can (`pg_restore --list`).
- [ ] Nothing on the scratch side can send mail, fire webhooks, take payments or run scheduled jobs.
- [ ] You took the file from where the backup is kept, not the fresh copy on the machine that made it.
- [ ] The decryption key and the steps are reachable if the original server is gone.
- [ ] The scratch copy holds real personal data: restrict it like production.

## Restore

- [ ] Stop on the first error: `--exit-on-error` for `pg_restore`, `-v ON_ERROR_STOP=1` for a plain SQL file in `psql`. Otherwise a partial restore can scroll past as done.
- [ ] A separate PostgreSQL server lacks the source roles. Create them first (from `pg_dumpall --globals-only` output), or give `pg_restore` `--no-owner --no-privileges` and check grants separately.
- [ ] Note start and end time.

## Prove it

- [ ] Row counts for the main tables, against counts recorded when the backup was taken. Without those, record them from now on.
- [ ] Data gap: from the newest restored row in a busy table to now, or to the newest row on live (read only). That is what a restore today would lose.
- [ ] The file's age fits the backup schedule; an older file is a failed drill. A newest row well before the backup time is a separate sign that the backup missed data.
- [ ] Tables, indexes, constraints, views, functions and users or grants are present.
- [ ] Uploaded files and other stores outside the database are restored too, and a sample record opens its file.
- [ ] The application starts against the scratch copy and reads a known record, including an encrypted field if there is one.

## Record and clean up

- [ ] Write down: date, which backup, restore time, data gap, what was missing.
- [ ] Compare restore time and data gap with the limits the service has to meet. Too slow or too old is a failed drill.
- [ ] Destroy the scratch copy and the downloaded file.

Repeat after any change to the backup job, the engine's major version or the storage location, and on a fixed schedule such as quarterly.
