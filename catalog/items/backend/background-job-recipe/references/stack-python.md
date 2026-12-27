# Celery and RQ

Read when: the worker is Python. Check the docs for your version.

Celery:

- By default a message is acknowledged just before the task runs, so a crash can lose it. `acks_late=True` acknowledges after return; the task must then be idempotent.
- A killed child process is still acknowledged unless `task_reject_on_worker_lost` is on.
- `max_retries` defaults to 3 and applies to `self.retry` and `autoretry_for`. Name the exceptions worth retrying; turn on `retry_backoff`.

RQ:

- Pass a `Retry` object to `enqueue()` with `max` and `interval`. Delayed retries need a worker started with `--with-scheduler`.
- Failed jobs stay in the failed job registry: watch it.
