---
name: multi-service-rollout
description: "Use when a job payload on a queue changes or an API and its worker deploy together. Which side ships first, how long to keep the old message version, rollback, and when a replay is unsafe."
---
# Multi-service rollout

## Lessons

### Order

1. Write both message shapes, old and new, with who reads and who writes each.
2. Ship a consumer that accepts both. Confirm it processes old messages.
3. Then ship the producer that writes the new shape.
4. Keep both readable until the ready, delayed, retrying and dead-letter stores hold no old message and no producer rollback is possible.
5. Remove old-shape support in a later release.

Write the rollback before you start: producer first, and the consumer stays able to read the new messages already queued.

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Producer shipped first | Consumer errored or dropped jobs | Old code could not read the new shape | Shipped the consumer first | The consumer never reads the changed part |
| A required field was added | Older queued jobs failed | No default existed | Made it optional with a default until drained | No older message can exist |
| A field was renamed or changed meaning | Wrong results with no error | A name was reused | Added a new field and removed the old one later | The queue was verified empty and producers stopped |
| New field arrived | New jobs went to dead letter | Consumer validated strictly | Ignored unknown fields | An unknown field changes what must be done |
| Main queue looked empty | Failures appeared later | Delayed, retried and dead-letter jobs were not counted | Counted every store before removal | The queue has none of those stores |
| A rollback purged the queue | Accepted user work was lost | Queue was treated as a cache | Paused consumers and kept the jobs | The jobs are disposable and the user agreed |
| Consumer was rolled back | New messages failed | It went below the new shape while they were queued | Kept the dual reader | No new-shape message was ever written |
| A job timed out and was replayed | A customer was charged twice | Timeout was read as failure | Treated the outcome as possibly done, checked the provider record, used an idempotency key | The call has no outside effect |
| Consumer restarted mid-job | The job ran twice | No graceful drain | Stopped intake, finished or released, then restarted | The job is safe to run twice |
| Success claimed from a local run | It failed in production | The evidence class was not named | Named each claim as local, CI, pre-production or production | Never skip it |

### Example

A web service queues "make a report" jobs and a worker builds them. The job gains an output format field. The worker ships first and reads a missing field as the old format; an old-shape job proves it. The web service then sends the field. Rollback reverts the web service only. The default is removed in a later release, after all counts of old jobs are zero.

### Also

- A rolling update runs two versions of one service at once, so compatibility is needed inside a service too.
- Managed platforms may roll out gradually, and self-hosted brokers differ in how unacknowledged jobs return. Read your queue's documentation on retries, delays and dead letters.
- Run CI for both services without live credentials and with pinned dependencies, so a green run can be repeated.
- Ask before any queue purge, before replaying a job that may have been billed, and before a change the previous consumer cannot read.
