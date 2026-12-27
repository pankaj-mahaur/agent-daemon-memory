---
name: rate-limit-design
description: "Use when bots or one client hammer a login, signup form or endpoint, one account could use up capacity, or a route needs a rate limit or quota, or real users get blocked."
---
# Rate limit design

Decide what is counted, and by which key, before writing a limiter.

## What you protect

Money, a scarce resource, an account against guessing, or storage. The answer sets the key and what happens when the counter is unavailable.

## Key

Prefer, in this order:

1. signed-in user or API credential;
2. the target under attack (the account or phone number, for sign-in and code sending);
3. session;
4. network address.

An anonymous session is chosen by the client (dropping the cookie gives a new one), so it only separates honest users. Against abuse or spend, pair it with a per-target limit, a generous address limit or a global ceiling, and also cap the creation of new sessions.

Sensitive routes often need two limits: per target and per source. Prefix every key with the route and limit name so limits do not collide.

**Network address.** Trust only the forwarding header set by the proxy you configured (check your host's documentation). A client can send any such header, so read an address chain from the trusted end, not the first entry. An office or mobile network puts many people behind one address: keep address-only limits generous.

**Unknown callers never share one bucket.** A fallback such as the string "unknown" fills one counter for everyone without a key, turning a protection into a site-wide lockout. Use another key (session), a separate and larger global ceiling, or require sign-in, and log it.

## Counter store

- Process memory only for one long-running process where loss on restart is fine. Expire old keys or the map grows for ever.
- Several instances or serverless: a shared store with atomic increment and expiry, or a database row with a conditional update.
- Never read the count and then write it in two steps: parallel requests all pass.

## Window

| Window | Trade-off |
|---|---|
| fixed | simplest; allows about twice the limit across a boundary |
| sliding log | exact; stores every hit |
| sliding counter | close to exact, cheap |
| token bucket | use when short bursts are fine |

Decide whether refused attempts count. If they do, a retrying client may never recover.

## Caps and quotas

- Set each cap from real normal peak plus headroom. Layer only as needed: per minute, per day, concurrent (long jobs: for example one active job per session plus a per-user cap), and a global daily ceiling for paid calls.
- Quota with refunds: reserve before the work, confirm on success, release on failure. An unclear outcome is neither refunded nor retried automatically until checked.
- For a storage limit, count new records, not updates to the caller's own.

## Response and failure

- Refuse with status 429, a Retry-After header and a plain message. The message must not reveal whether an account exists.
- Counter store down: refuse for guessing and spend, allow for cheap reads, alert in both cases.
- Only the server can refuse. A client delay or cancelled request is not cost control.
- Guard the operation, not one route to it: a second path must hit the same limit.

## Tests, with a fake clock

- The call at the limit passes; the next is refused.
- After the window it passes again.
- Two callers do not affect each other, and a missing address does not block others.
- Parallel requests do not exceed the cap.

## Done means

Each limit has its key, window, cap, store and failure behaviour written down, with the option of no cap weighed against it, and the tests pass. Log refusals by limit name and watch them after release.

Stop if there is no trusted way to identify the caller and no decision about the fallback.
