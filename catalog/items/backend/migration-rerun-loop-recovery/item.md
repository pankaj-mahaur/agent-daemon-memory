---
name: migration-rerun-loop-recovery
description: "Use when a service keeps restarting and the log shows the same migration failing each time. A runbook to diagnose, back up, repair the record and restart."
---
# Migration rerun loop recovery

Read when: a service restarts over and over and every start fails on the same migration.

## Why it loops

The runner applies a migration and writes its "applied" record in one transaction. One statement fails, everything rolls back including the record, so the next start runs the same file again. A common cause: the column or index already exists (a hand fix, a half-applied earlier run, a renamed file), so adding it errors.

## Confirm it

All of these should hold before you use this runbook:

- The same migration name and the same database error repeat in the log.
- The restart count climbs and the app never starts listening.
- Reading the live schema shows part of that migration already present.

A different error each time, or an error from app code, is another problem.

## Recover

Do this in order. Every write here touches live data, so a person runs it or approves each step.

1. Stop the service, or its supervisor will keep retrying while you work.
2. Back up with the engine's own backup method. For SQLite do not copy only the main file while a write-ahead log exists; use its backup command. Open the copy and confirm it reads.
3. Read, do not write: the applied record and the current definition of every table the migration touches.
4. List each statement of the file as done, not done or partly done. Compare column types, defaults, constraints and index columns, not just names.
5. On a restored copy, run the missing statements and the record insert as in step 6, then start the app against it. It holds live data, so isolate it first: switch off outgoing mail, scheduled jobs, webhooks, and payment and other external credentials.
6. Apply the missing statements to the live database. Read the schema back, and only when every statement shows as done, insert the record in the runner's own format (exact name, and checksum if it stores one). Prefer the tool's own command for marking a migration applied when it has one.
7. Start the service. Watch it for longer than one restart interval and call a real endpoint.

Run the statements as a script that stops at the first error. Typed or piped into a database shell, a failed statement may not stop the ones after it, `COMMIT` included. Use `sqlite3 -bail`, or `psql` with `-v ON_ERROR_STOP=1`; in `mysql`, run a script file and do not force it to continue.

```text
BEGIN;
-- only the statements marked "not done"
COMMIT;
```

The record insert is a separate, later run, after the read-back.

## Traps

- Marking it applied first. Any missing statement, often a data backfill or an index after the failing line, is then skipped forever. This is the costly mistake: the app starts and breaks later.
- Editing the shipped file so it passes. Other environments already ran the old text and now differ. Fix forward with a new numbered migration.
- A unique index that fails on duplicate rows is a data problem. Decide which rows stay, with a person, before retrying.
- Some statements do not roll back or cannot run in a transaction. MySQL commits implicitly around most schema statements. PostgreSQL refuses to build an index concurrently inside a transaction, and a failed concurrent build leaves an invalid index that "if not exists" will skip: drop it first.

## Prevent

- Use "if not exists" where the engine has it. SQLite has none for adding a column, so check the table definition in code first.
- Test each new migration on a fresh database, on a copy of the previous release, and on one where its first statement was already applied.
- Make the runner fail once and stop with a clear message instead of restarting forever.
