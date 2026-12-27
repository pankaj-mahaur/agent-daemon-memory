# Queue side: BullMQ with TypeScript

Read when: the queue is BullMQ.

Checked against docs.bullmq.io on 2026-12-24.

## Exhaustive registry

Declare the job-type to schema map with `as const satisfies Record<JobType, ZodTypeAny>`. A job type without a schema, or an extra key, fails the type check. Derive queue names from one `as const` list, and register one worker per name.

## Job ids

- Adding a job whose custom id is still in the queue is silently ignored, and that includes kept failed jobs. To rerun one, call `retry()` or remove it first.
- After a job is removed (for example by `removeOnComplete`), its id can be added again, so the database row, not the queue, is your duplicate guard.
- A custom id must not contain `:` and must not be digits only.

## Stalled jobs

A worker that stops renewing its lock (crash, blocked event loop, CPU-heavy work in process) has its job moved back to waiting and run again; after the stalled limit (default 1) it fails. Assume any handler can run twice.

## Concurrency

Set `concurrency` explicitly in the worker options: 1 when the GPU is in the worker process. For a remote endpoint, keep the total across processes no higher than the endpoint's maximum workers. The option is per worker process, so several processes multiply it.
