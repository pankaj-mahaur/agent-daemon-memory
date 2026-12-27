---
name: user-data-registry-check
description: "Use when a new table, column, file folder, cache or outside service will hold personal data, or when asked whether account export and deletion still cover everything."
---
# Personal data registry check

Read when: a change adds somewhere personal data lives, or renames, splits or copies such a place.

One list in code names every such place, and export, erasure and a coverage test all read it. Find the existing list first and extend it. If there is none, propose one small module; never start a second.

## Register the place

- [ ] Is it tied to a person, directly or through a parent row? Grandchild rows count.
- [ ] Listed with the column or key that links it to the person.
- [ ] Deleted children-first, or by a cascade you have seen work with foreign keys enforced.
- [ ] Consent-based data such as health is also on a list that is erased when consent is withdrawn while the account stays.
- [ ] Each token, hash, key, password or recovery code is marked secret, so export omits it. An exemption names the exact column, not a name pattern.
- [ ] Outside the database: uploads, caches, search indexes, mail and analytics providers, logs. Each has an erasure route, or a written reason and retention period (backups, legal duty).
- [ ] Anything left out is an explicit exclusion with a reason.

Which data is special and how long it may be kept depends on law and product: confirm, do not assume.

## Coverage test

- [ ] The expected set comes from somewhere other than the registry: a scratch database built by all migrations, or model definitions and key-prefix constants where there is no schema. Two hand-written lists compared prove nothing.
- [ ] It follows indirect links, not only a user id column.
- [ ] It fails for any store linked to a person that is neither registered nor excluded with a reason.
- [ ] Seen failing: add an unregistered table with a column that links to the user to a scratch database (never a live one), run, remove it.

## Behaviour test, on a disposable database

- [ ] Seed one row per registered place for a test user and a control user, and assert each insert landed.
- [ ] Export contains every place and no secret value.
- [ ] After erasure the test user has zero rows and the control user's counts are unchanged.
- [ ] Clean up by exact key.

## When data was copied in, or a rule is about to be enforced

- [ ] Per column: share of nulls and empties, duplicates on the key that should be unique, minimum, maximum, out-of-range values.
- [ ] Row counts across each copy and join match an independent count.
- [ ] Values changed by type conversion, especially where local and production differ in strictness.
- [ ] Before adding a constraint or validator, count the existing rows it would refuse.
- [ ] Report counts, never the personal values.
