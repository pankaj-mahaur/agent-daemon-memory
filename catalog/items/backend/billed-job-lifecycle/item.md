---
name: billed-job-lifecycle
description: "Use when a job that costs credits or calls a paid service could charge twice on retry, or bill for a failed or cancelled run. Lists the rules for admit, run and charge, and the tests that prove them."
---

# Billed job lifecycle

Read when: you build or review an asynchronous job that spends credits or calls a paid service, or ask what happens if a worker dies after the charge.

States: reserved, queued, running, then succeeded, failed, cancelled or outcome unknown (held until reconciled). Terminal states never change. Cap per user, maximum attempts and lease length are project choices.

## Admission

- [ ] One transaction does it all: ownership check of every referenced object, limits, credit reservation, job row and outbox row.
- [ ] Limits and balance are enforced by a lock or constraint, not by check-then-insert.
- [ ] A repeated request with the same key returns the same job.
- [ ] Request fields are frozen at admission.

## Execution

- [ ] A worker holds a time-limited lease with a fence number that rises with each new holder, and renews it while working.
- [ ] Every worker write checks the fence, so a paused worker that wakes cannot overwrite.
- [ ] "About to call the provider" is recorded before the call. A new holder that finds it does not call again.
- [ ] The provider gets an idempotency key where it supports one.
- [ ] Built-in SDK and HTTP retries around the paid call are off, or you know exactly what they repeat. Attempts have a maximum.

## Settlement

- [ ] Reserve, then settle. The user is charged only when the job delivered a usable result.
- [ ] A paid call that delivers no usable result releases the hold but records the provider cost.
- [ ] A failure known not to be charged releases the hold.
- [ ] A timeout or crash after the call was sent is "outcome unknown": no automatic retry, and the hold stays until the provider or a person confirms what happened.

## Cancellation and side effects

- [ ] Cancel is a conditional state change made for the user, who holds no fence. On a finished job it changes nothing.
- [ ] Cancel before the call is recorded (reserved, queued, running): the job becomes cancelled, the hold is released and the fence rises, so the worker can neither record the call nor make it.
- [ ] Cancel after that (running or outcome unknown): record the request and keep the hold and the fence, so the outcome can still be written. Once it is known, settle by a written project rule; cancel does not undo the provider cost.
- [ ] Notifications go through the outbox after commit; large fan-outs run as batched jobs.

## Tests

One test each, against the real database engine where concurrency matters, with a fake provider that counts calls:

- [ ] Duplicate delivery charges once.
- [ ] A write with a stale fence is refused.
- [ ] A lease that expires mid-call leads to no second call.
- [ ] A provider timeout ends in outcome unknown with one call.
- [ ] Cancel in each state leaves the right balance.
- [ ] Two admissions at once respect the cap and the balance.
- [ ] A crash between commit and publish is recovered by the relay.
