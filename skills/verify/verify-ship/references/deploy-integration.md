# Integration tests (real dependencies)

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- docker compose
- Testcontainers (verify at runtime: read the library's docs for the repo's language and version, do not guess the API)

## When

- Code talks to a real database, queue, cache or HTTP service and mocks
  cannot prove the query, migration or wire format.
- A migration, driver upgrade or new query lands.
- A bug only shows up against the real dependency.

## Skip when

- The logic is pure and covered by unit tests.
- No container runtime is available: report `not run: docker absent` and ask.
- The only way to test is a shared database: that needs a human (R1).

## Steps

1. Look for the repo's own setup first: `docker-compose.test.yml`,
   `compose.*.yml`, Testcontainers in test helpers, a `test:integration` script.
2. Pin every image by version (or digest). Never `:latest`.
3. Bind ports to `127.0.0.1` with a random host port; keep data in tmpfs.
4. Wait on a health check, not a sleep.
5. Run the integration suite, then tear down with volumes (`down -v`).
6. Run it a second time from a clean start. Green twice, or it is flaky.

## Trust check

- Break the dependency on purpose (wrong port, stopped container) and confirm
  the suite fails. A suite that passes with the database down is mocking it.
- Confirm the test hits the container: one query result or row count in the log.
- No test reads a real `.env` or a shared host.

## Exit criteria

- All integration tests pass twice from a clean start.
- Images pinned, containers removed, no ports left open.

## Evidence to report

- Compose or container config path, image tags.
- Commands and exit codes for both runs; test counts.
- The trust check result (suite red with the dependency down).

## Anti-patterns

- `:latest` images, so the test changes under you.
- `sleep 10` instead of a health check.
- Pointing tests at a shared staging database.
- Leaving containers and volumes behind.
- Real passwords in the compose file (use `test-only` values).

## Scaffold

A compose file for a throwaway Postgres, validated and run twice in a temp dir.

```yaml
# compose.test.yml
services:
  db:
    image: postgres:16.4-alpine
    environment:
      POSTGRES_PASSWORD: test-only
      POSTGRES_DB: app_test
    ports: ["127.0.0.1::5432"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 2s
      timeout: 3s
      retries: 15
    tmpfs: ["/var/lib/postgresql/data"]
```

Ran (8 Dec 2026, temp dir):

```
docker compose -f compose.test.yml config -q                       -> exit 0
docker compose -p it -f compose.test.yml up -d --wait              -> exit 0 (run 1 and run 2)
docker compose -p it -f compose.test.yml exec -T db psql -U postgres -d app_test -tAc "select 1"  -> 1
docker compose -p it -f compose.test.yml down -v                   -> exit 0
```

Result line: config valid; up/query/down green twice from a clean start.
