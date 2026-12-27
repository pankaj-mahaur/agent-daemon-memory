---
name: seed-script
description: "Use when the user asks for seed, test or realistic fake demo data. Writes a rerunnable seed script that refuses production and is proven by running it twice, never used to move real data."
---
# Seed data script

The script outlives the request and someone will run it against the wrong database. So the guard comes before the data, and "safe to rerun" is shown, not claimed.

## When to use

- The user asks for seed, demo, sample or test data, or realistic fake records to show in a demo.
- A fresh local or test database must be filled with one command, so the app is not empty for a new developer.

## Not for

- Filling or correcting columns in real data: that is a backfill.
- Designing the tables.
- A feature or bug fix where nobody asked for data.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | the models the user names |
| roles | none |
| gate | plan |
| isolation | none |

1. Look first: schema or models, the data layer in use, any existing seed script or fixtures, and which database the current settings point to (host and name, never the password). Extend what exists.
2. State the plan and wait for a yes: models in parent-first order, rows per model (default 10, enough to page a list only if asked), target database, script path and command.
3. Write the guard as the first thing the script does. Allow only listed targets, matching both the host (such as a local one) and the database name (such as one ending in `_test` or `_dev`). A local address alone proves nothing: it can be a tunnel to a live server. Anything else exits non-zero before connecting for writes. An environment variable saying "not production" is not enough on its own, and there is no override flag.
4. Write the data:
   - Give each row a stable key the script owns (slug, reserved email domain such as `example.com`, fixed id) and upsert on it. A key without a unique constraint does not make an upsert safe.
   - Leave rows without a seed key alone. No truncate and no delete.
   - Fix the random seed. Make dates relative to today, so "upcoming" and "last 7 days" screens do not go empty next month.
   - Include the awkward rows: longest allowed text, non-Latin characters, an empty optional field, zero children, many children, each status value.
   - Never copy real people's data. Test logins get a password read from the environment.
5. Wrap one run in a transaction where the store allows it, and print created and updated counts per model.
6. Add the command where the project keeps its commands.
7. Prove it on a disposable database: run it, record row counts and the seed keys, run it again. Counts and keys must be identical and both runs must exit 0.
8. Prove the guard with a made-up disallowed target that cannot resolve. Set it for that one command only, such as an inline environment value, and leave the settings files alone. If only a file can hold it, point the run at a copy of that file. If neither works, save the original first, restore it right after the run and compare the two. The refusal must name the made-up target; otherwise the new value was not read. Never test with the real production address.

## Stops

- The current target is not clearly local or disposable: ask which database is meant.
- The schema is missing or contradicts the migrations: say so, do not guess columns.
- The request needs records about real people: stop and ask for made-up ones.

## Done means

- The second run changed no counts and added no keys, with both outputs shown.
- The guard's refusal was seen.
- The command, the target rule and any login variable are written where the next person looks.
- Lessons worth keeping are offered at wrap-up.

## Failure modes

- Second run duplicates child rows: join or child tables were inserted, not upserted. Give them a composite unique key.
- Second run resets someone's edits: the upsert overwrites seeded rows. Say so in the script header, or create only when absent if edits should survive.
- Explicit ids break the next insert: the id sequence did not advance. Reset it after seeding.
- A seed passes on an empty database and fails on a used one: a unique field collides with a hand-made row. Use a clearly reserved prefix or domain.
