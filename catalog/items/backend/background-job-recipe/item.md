---
name: background-job-recipe
description: "Use when work should run asynchronously with retries, off the request, or when a redelivered message runs a task twice. Walks the touchpoints for one queue job type and makes its handler idempotent."
---

# Background job recipe

Delivery is at least once, so every handler will sometimes run twice.

## When to use

- A new background task needs a queue handler.
- An existing handler must be safe when delivered twice.

## Not for

- Jobs that spend money or credits: they need billing invariants as well.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | standard |
| scope | one job type |
| roles | none |
| gate | plan before editing |
| isolation | local worker with mocked services |

1. Read one existing handler of the same kind, plus the queue list, payload definitions and job-type storage.
2. List the touchpoints and files to change, the retry and concurrency choices and what is left out. Show this plan to the user and edit only after they agree.
3. Declare the job type where types are stored (a database enum needs a migration).
4. Define the payload schema in the shared place and register it in a type-to-schema map the compiler checks for completeness.
5. Register the queue name, then wire the worker: reuse the generic handler when the shape is the same (submit, poll, write back), else add a handler and add it to the start-up list.
6. Enqueue by writing the job row and an outbox row in one transaction; a relay publishes from the outbox. Two separate writes can crash in between.
7. In the handler, validate the payload first and check ownership of everything it references. Pass ids and storage keys, never file bytes, and cap the payload size.
8. Make it idempotent by job id with an atomic claim: one conditional update, under a row lock or an equivalent guard, that moves the row to running from queued, from waiting for a retry, or from running with an expired lease, and sets the lease, attempt count and start. If it changes no row, do no work: return the stored result of a succeeded job, and leave a failed one closed. If another run still holds the lease, hand the message back for later, or let a sweeper requeue expired rows, so a crash of that run does not lose the job. Record success or failure with the error only while the claim is still yours, and give each outside effect a key derived from the job id.
9. Build output keys from the job id through one helper, so a rerun overwrites. Mark success only after the output is stored; fire notifications after commit.
10. Set concurrency by resource: one for an exclusive device, higher for network or CPU work as measured.
11. Set maximum attempts with backoff, send exhausted jobs to a dead-letter place someone watches, and do not retry permanent errors such as a bad payload. Do not rely on library defaults.
12. Set the queue lock or visibility timeout, and the row lease, above the longest run, or renew them while working.
13. Smoke test with a typed enqueue script and mocked services: see enqueued, received, completed. Then deliver the same job id to the handler twice, once after the first run has finished and once while it is still running (call the handler directly or publish a second message for the same row): the handler is entered both times and the work is done once.
14. Say what this change leaves out, such as dashboards or deployment.

Read when: the worker uses BullMQ: `references/stack-node.md`.

Read when: the worker uses Celery or RQ: `references/stack-python.md`.

Read when: the worker uses Sidekiq or a cloud queue: `references/queue-tools.md`.

## Stops

- No durable queue exists (jobs live in the web process memory): raise it before adding more.
- The new type needs a migration on shared data: ask first.

## Done means

- The build fails if a payload schema or queue registration is missing.
- The smoke test reaches completion, and a duplicate that reaches the handler does no extra work.
- Lessons went to wrap-up.

## Failure modes

- A long job outlives its lock and is delivered again while still running.
- The stored enum, queue list and payload map drift apart.
- A smoke test that stops at "enqueued".
