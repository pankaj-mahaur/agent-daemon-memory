# Provider fallback chain

Read when: the change touches fallbacks, timeouts, retries or response parsing.

- Find where the order of tiers, the triggers (rate limit, quota or payment, provider error, timeout) and the timeouts are set.
- Retry only transient errors (network, rate limit, server error), with exponential backoff and a small cap of about three. Never retry authentication or validation errors.
- Count the SDK's own default retries into the worst-case time; look the default up in its documentation.
- Parse every response shape the chain can return. A parser that reads one shape reports an empty answer that was not empty.
- Report health per tier, not for the chain as a whole.
- A shared free pool rate-limits much sooner than a per-account quota.
- Switch models by configuration, then restart.
