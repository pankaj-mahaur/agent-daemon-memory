# Sidekiq and cloud queues

Read when: the worker is Sidekiq or reads a managed cloud queue. Check the docs for your version.

Sidekiq:

- By default a failed job is retried 25 times over about 20 days, then moved to the Dead set. Set a lower number where a late run would be wrong.
- A job with retries turned off is discarded, not kept in the Dead set.

Cloud queues:

- A received message is hidden for a visibility timeout; if the handler has not deleted it by then, it is delivered again. Extend the timeout while a long job runs.
- Configure a dead-letter queue and a receive limit, and alert on anything that lands there.
- Delivery is not exactly once unless the service documents it, and even then keep the idempotency check.
