---
name: backend-service-patterns
description: "Use when one handler does parsing, rules and queries, an outside service times out and requests fail, or permission checks, request throttling, errors or streaming need doing properly."
---
# Backend service patterns

Habits for server code, with the traps that copied samples carry. The costliest one: retries stacked in the client library, the service and the queue at once, so attempts multiply (3 x 3 x 3 is 27 calls) against something already failing.

## When to use

- A handler does parsing, business rules and queries in one place.
- Calls to an outside service need a retry or fallback policy.
- Error handling, permission checks or request limiting are being written or reviewed.
- A response is sent while it is still being produced.

## Not for

- Designing the shape of an endpoint or payload.
- Choosing a caching strategy, designing a limiter algorithm, or building a job queue.

## Steps

1. Read the neighbouring routes first and follow their layering and error type.
2. Split by job, skipping layers a tiny script does not need: the handler validates input and formats output; a service holds business rules; one data layer alone talks to storage.
3. Fix the queries. Select only needed columns. Replace a query inside a loop with one lookup by a list of ids and a map, or a join. Index filter and sort columns. Write many rows in bulk. Check by logging query count for one item and for many: it must not grow with the rows.
4. Put writes that must succeed together in one transaction. Keep calls to outside services out of it.
5. Keep one central error handler: validation failures to 400, expected errors to their own status with a safe message, everything else logged and returned as a generic 500. No stack trace or query text reaches the client.
6. Pick one layer that owns retries and switch the others off.

| Failure | Action |
|---|---|
| Timeout, connection reset, 502, 503, 504, or 429 from a short rate limit | Retry with exponential backoff and jitter; obey a retry-after value |
| 400, 401, 403, 404, validation | Fail at once |
| 429 or another error whose body or code says quota or billing is spent | Do not retry: fall back or fail |
| Provider still down after the retries | Fall back or fail |

A common start is 3 retries after about 1, 2 and 4 seconds, inside a total time budget. Retry a write only with an idempotency key.

7. Place auth: verify identity as the request enters, check permission next to the operation, and limit each query for private data to what the signed-in user or their team may see, using the verified identity and never an id from the request. When checking a token, pin the accepted algorithm and check expiry and audience. Recheck privileged roles on the server; do not rely on the claim in the token. 401 means not identified, 403 means not allowed.
8. Limit requests by verified identity, or by an address taken only from your own proxy's header. Never share one "unknown" bucket. In-process counters work for one instance only; use a shared store beyond that, and evict old entries. Answer 429 with a retry hint.
9. Treat an in-memory job queue as a demo: a restart loses jobs. Use a durable queue or jobs table with retries, a dead-letter place and idempotent handlers.
10. Log structured entries with request id, route, duration and, where allowed, user id. No secrets or personal data.
11. For costly file processing, key the result cache on a hash of the file content plus the settings, never the path. Wrap a pure function, and treat a corrupt entry as a miss.
12. For streaming, follow the reference.

| File | Read when: |
|---|---|
| references/streaming.md | a response is streamed to the client |

## Stops

- A change would alter a public response or status code that clients rely on: show it first.
- A retry would repeat a write with no idempotency key.
- A schema or index change would run against live data: rehearse on a copy first.

## Done means

- Each changed route has a test for success, bad input, not signed in and not allowed.
- The query count stays flat as rows grow.
- In a test setup with a stub upstream, never against the live service, a forced failure shows the planned number of attempts, counted at the stub.
- The project's test run passes.

## Failure modes

- A layer or queue added where a direct call was enough.
- A retry helper copied as is: it retries 400s and has no jitter.
- A limiter that trusts a forwarded header sent by any caller.
- A permission check in the route list but not where another caller reaches the operation.
