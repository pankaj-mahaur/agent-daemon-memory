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
- No container runtime is available: report `not run: docker absent` and go on.
- The only way to test is a shared database: that needs a human (R1).

## Steps

1. Look for the repo's own setup first: `docker-compose.test.yml`,
   `compose.*.yml`, Testcontainers in test helpers, a `test:integration` script. Unverified tool names: probe at runtime.
2. Pin every image by version. In CI, pin by digest (`image@sha256:...`) so the
   tag cannot move. Never `:latest`.
3. Bind ports to `127.0.0.1` with a random host port; keep data in tmpfs.
4. Wait on a health check, not a sleep.
5. Use a unique project name per run (`-p verify-<random>`) so parallel runs and
   other stacks are never touched. Run the suite, then tear down with `down -v`.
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

**Ran:** `docker compose -p $P -f compose.test.yml up -d --wait` (then a psql query; Docker Compose 5.8.1, postgres:16.4-alpine already present locally (pulled during authoring, before the downloads rule), temp folder)
**Result:** config exit 0; up exit 0; query exit 0 printing `1`; green twice from a clean start
**Trust check:** stopped the db container → the same query exited 1 (`service "db" is not running`)

A compose file for a throwaway Postgres (image already present locally (pulled during authoring, before the downloads rule)),
validated and run in a temp dir,
with a red run proving the check depends on the database.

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

Ran (8 Dec 2026, temp dir, `P=verify-$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')`, here `verify-c50dac`):

```
docker compose -f compose.test.yml config -q                          -> exit 0
docker compose -p $P -f compose.test.yml up -d --wait                 -> exit 0
docker compose -p $P -f compose.test.yml exec -T db psql -U postgres -d app_test -tAc "select 1"  -> exit 0, prints 1
docker compose -p $P -f compose.test.yml stop db                      -> exit 0
docker compose -p $P -f compose.test.yml exec -T db psql ... "select 1"  -> exit 1 (red: service "db" is not running)
docker compose -p $P -f compose.test.yml down -v                      -> exit 0
```

An earlier pair of clean runs (up, query, down) was green twice.

Result line: green with the database up, red (exit 1) with it stopped; stack removed.
