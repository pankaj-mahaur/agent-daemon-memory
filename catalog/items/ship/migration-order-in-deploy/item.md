---
name: migration-order-in-deploy
description: "Use when a release carries a database migration and you must decide what deploys first. Order table for additive, removing, renaming and constraint changes."
---
# Migration order in a deploy

Read when: a release changes stored data and code, and both must reach a running system.

One rule decides most cases: during a rollout, and after a code rollback, old code runs against the new schema. Every step must work for the version before it.

## Order by change

| Change | Order | The trap |
|---|---|---|
| New table or nullable column | migrate, then code | none if old code does not select or insert by position |
| New required column | 1 migrate as nullable or with a default; 2 code that writes it; 3 backfill; 4 add the constraint | old code inserts rows without it and fails once the constraint is on |
| New unique or foreign key rule | 1 code that stops producing violations; 2 clean old rows; 3 add the rule | a duplicate written between cleanup and rule aborts the migration; adding it can block writes while old rows are checked |
| New index | 1 build it without blocking writes, where the database offers that; 2 code that depends on it | a plain build can block writes on a busy table until it ends |
| Drop a column or table | 1 if a column is required with no default, give it one, or make it nullable if readers cope with empty; 2 code that no longer reads or writes it; 3 a later release drops it | inserts fail once code stops writing a required column; data mappers often select every column they know |
| Rename | treat as add, write both, backfill, switch reads, relax the old column (step 1 of drop), stop old writes, drop | a single rename statement breaks every instance still on old code |
| Type change | same as rename, with a new column | in-place rewrites can lock a large table |
| New value in an enum or status | code that can read it, then code that writes it | old readers crash on a value they do not know |
| New queue or event payload shape | consumers first, producers second | messages already queued keep the old shape |

Dropping and rolling back do not mix: keep the old structure until you would no longer go back to the version that used it.

## Who runs it

- One job or one instance runs the migration; the app instances start after it succeeds. Several replicas migrating at boot race each other.
- Set a short lock timeout on the migration and retry: a statement waiting for a lock can queue live traffic behind it.
- A failed migration stops the rollout. It must not leave new code serving against the old schema.
- If the pipeline runs migrations, do not also run them by hand: the two histories drift.

## Before you press deploy

- [ ] Each step above that needs its own release is its own release.
- [ ] The previous version was started against the migrated schema on a copy.
- [ ] The migration was timed on data of realistic size.
- [ ] Before a drop or rewrite: a backup exists, and you have looked at its date and size.
- [ ] You know what reverting means: additive changes can stay; destroyed data only returns from the backup, and writes made since then are lost.
