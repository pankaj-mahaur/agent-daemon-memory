---
name: webhook-receiver-checklist
description: "Use when building, reviewing or debugging a webhook endpoint: signature over the raw body, replay window, fast 2xx, duplicates, ordering and tests with recorded events."
---
# Webhook receiver checklist

Read when: you write, review or debug an endpoint that receives events from another service.

## Verify before you parse

- [ ] Compute the signature over the raw bytes as received. A body parser that runs first and re-serialises the JSON breaks the check. This is the usual cause of "the secret is right but verification fails".
- [ ] Use the provider's library where one exists. By hand: HMAC as documented, compared in constant time, never with a plain equality operator.
- [ ] Missing or bad signature: reject with a 4xx and do no work.
- [ ] If the provider signs a timestamp, reject old ones. Keep the server clock synced, and never set the tolerance to zero where zero means "off".
- [ ] One secret per endpoint and per environment, read from the secret store. Plan how to change it without dropping events.
- [ ] HTTPS only. No key or token in the URL.

## Answer fast, work later

- [ ] Store the event durably (queue or table), then return 2xx. Do the slow work in a worker.
- [ ] If storing fails, return an error. A 2xx tells the sender the event is safe with you.
- [ ] Failed work goes to a retry with a cap, then to a place someone looks.

## Expect repeats and disorder

- [ ] Put a unique constraint on the event or delivery id. Insert first. On a conflict, read the status: if it failed, or has sat at received too long, queue it again; otherwise do nothing more. Then answer 2xx.
- [ ] Do not mark an event done before the work succeeded. Keep a status (received, done, failed). Otherwise a crash mid-way makes every retry look like a duplicate and the event is lost.
- [ ] Commit the effect and the "done" mark in one transaction, or pass an idempotency key to the outside call.
- [ ] Assume no ordering. Before changing state, fetch the current object or compare a version, so a late old event cannot overwrite a newer one.
- [ ] Unknown event types and actions: answer 2xx, log, ignore.

## Know what the sender does on failure

Read on 2026-12-25. Verify these again before you rely on them, and write the same rows for your own provider.

| Point | Stripe | GitHub |
|---|---|---|
| Signature header | `Stripe-Signature` | `X-Hub-Signature-256` |
| Replay | libraries allow 5 minutes by default | no signed timestamp |
| Time to answer | quickly, before slow logic | 2xx within 10 seconds |
| Failed delivery | retried up to three days in live mode | not redelivered automatically |

So with GitHub an outage loses events unless you redeliver them yourself. A redelivery keeps the same delivery id, in `X-GitHub-Delivery`.

That header is outside GitHub's signature, which covers the body. It catches honest redeliveries, but someone replaying a captured request can change it. Against replay, rely on HTTPS, and make effects idempotent on the object id and state in the signed body, or fetch the current object.

```print
https://docs.stripe.com/webhooks
https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks
```

## Test with recorded events

Record real payloads from the provider's test mode, remove personal data and keys, and sign them in the test with a throwaway secret. Run against a test database only.

- [ ] Valid event: one effect.
- [ ] Same event twice, and twice at the same moment: one effect.
- [ ] One changed byte in the body: rejected.
- [ ] Old timestamp, where one is signed: rejected.
- [ ] Newer event, then the older one: state stays new.
- [ ] Worker killed mid-way, then redelivered: the effect happens once.
