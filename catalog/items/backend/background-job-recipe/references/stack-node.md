# BullMQ

Read when: the worker is built on BullMQ. Check the docs for your version.

- Without an `attempts` option a failed job is not retried. Set `attempts` and `backoff` (fixed or exponential) on the job or in the queue's `defaultJobOptions`.
- `attempts` without `backoff` retries at once.
- Set `concurrency` on the Worker.
- An add with a job id that the queue already holds is ignored, so adding twice does not test how the handler treats a duplicate.
- A worker that cannot renew its lock, often because the processor blocks the event loop, leaves a stalled job: it goes back to waiting, or to failed after too many stalls. The handler must tolerate that second run.
- Parse the job data with your schema at the top of the processor; TypeScript types do not check queued data.
