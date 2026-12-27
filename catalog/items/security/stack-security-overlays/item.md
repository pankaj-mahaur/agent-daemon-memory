---
name: stack-security-overlays
description: "Use when hardening or reviewing Django, Next.js on Node, or hosted Postgres with row-level security, for example before a first deploy. Framework settings and traps with a check for each."
---
# Stack security add-ons

Read when: a Django, Next.js or row-level-security app needs its framework settings reviewed.

## How to use it

1. Read the manifest for the stack and its installed version, then open only the matching file.

## Variants

| File | Read when: |
|---|---|
| references/stack-django.md | the app is Django, with or without its REST framework |
| references/stack-nextjs.md | the app is Next.js running on Node |
| references/stack-postgres.md | the database is hosted Postgres with row-level security |

## Row schema

2. Every row gives the setting or trap, the failing form, the passing form and how to prove it. Version notes were checked on 2026-12-24; confirm them against the installed version.
3. Run checks with production settings. A value that is right in one environment file while production loads another is still a fail. Run the proofs on a test system or a copy with those settings, never on live data: some insert or change rows, upload files or send abusive requests.
4. Report each row as pass, fail, not applicable or not checked.

## Traps in old advice

Several once-common settings are now gone or useless. Do not add a setting from memory; confirm it exists in your version.
