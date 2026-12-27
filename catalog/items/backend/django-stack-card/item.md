---
name: django-stack-card
description: "Use when working on a Django or DRF backend: key conventions at a glance for ORM queries, a query per row, where logic goes, migrations, serializers and viewsets."
---
# Django and DRF card

Decisions and traps for code inside a project. Check the installed framework version before using anything version-specific.

| File | Read when: |
|---|---|
| references/serializers-and-viewsets.md | you add or change a serializer, viewset or custom action |
| references/caching-and-signals.md | you add a cache, a signal or work that depends on a commit |
| references/migrations.md | you change a model, write a data migration or ship a schema change |

## Layout and settings

- Group apps under one folder, apart from the project config. Per app: models, views, serializers, urls, permissions, filters, services, tests.
- Settings: a base module plus development, production and test. Base is safe by default (debug off, allowed hosts empty); each environment opens only what it needs.
- Secrets and database values come from the environment. Add debug tooling only in development.
- Production: HTTPS redirect, secure cookies, strict transport security. Raise the transport security lifetime gradually; a long value, subdomains and preload are hard to undo.

## Querysets and managers

- Put reusable filters on a custom `QuerySet` and expose it with `as_manager()`, so they chain. Use a manager method only for work that starts from the model, such as creating a row with its related rows.

| Relation | Load with |
|---|---|
| foreign key, one-to-one | `select_related` |
| many-to-many, reverse foreign key | `prefetch_related` |
| filtered or ordered child list | `Prefetch` with its own queryset |

- Calling `.filter()` or `.order_by()` on a prefetched relation issues a new query per row. The prefetch is then pure waste.
- Index what a named query filters and orders by, equality columns first, then the range or sort column. Declare it in the model `Meta`.

## Bulk writes

| Call | Runs `save()` or `delete()` | Signals sent |
|---|---|---|
| `bulk_create`, `bulk_update`, `QuerySet.update` | no | none |
| `QuerySet.delete` | no | delete signals |

Audit logs, derived fields and cache clearing that live in `save()` or a save signal are silently skipped. Search for them before switching a loop to a bulk call.

## Services and transactions

- A use case that writes several models is one service function with one `atomic` block. Views stay thin.
- Compute totals on the server and copy the price into the order line at purchase time.
- A read, then a write, of a counter or stock level loses updates. Use an `F` expression with a condition, or `select_for_update` inside a transaction. SQLite ignores the lock, so test this on the real database.
- Do not call a payment or other outside service inside the transaction: it holds locks and cannot be rolled back. Commit a pending record, call with an idempotency key, then record the result.
- Email, task enqueue and cache clearing that depend on the commit go in `transaction.on_commit`. Otherwise they run for rolled-back data, or a worker reads before the row exists.

## Traps

- A test with one row never shows a query per row. Assert the query count with several rows.
- Claim a speed fix only with the query count before and after.
