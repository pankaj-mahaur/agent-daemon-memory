# Retries and idempotency

Read when: something may be retried.

- Retry only failures that can pass next time: timeouts, rate limits, temporary unavailability. Never a validation or permission error.
- Grow the delay between attempts and add random jitter.
- Cap both the number of attempts and the total time.
- Let one layer own the retry. Retries stacked in three layers multiply into many calls.
- Retry a write only with an idempotency key, or after checking whether the first attempt took effect. A timeout does not mean nothing happened.
