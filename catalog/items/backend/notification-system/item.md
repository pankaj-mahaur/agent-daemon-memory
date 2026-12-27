---
name: notification-system
description: "Use when a feature must alert people by in-app list, push or email, a bulk or scheduled send is planned, or an alert arrived late, twice or never."
---
# Notification system rules

Every alert goes through one function, so it is sent once, after the data is real, and a missing one can be traced.

## The funnel

1. **One notify function** takes event type, recipient, data and a reference key. Features never call the push or mail provider themselves.
2. **One rule layer inside it** decides per event: category, channels, text, link, on or off. Call sites decide none of this.
3. **Send after the database commit.** An alert about rolled-back data cannot be taken back.
4. **A notification failure never breaks the caller.** Catch it, log it, let the business action succeed.
5. **Unique reference key,** enforced by a unique constraint: event, object and recipient, plus a time window for reminders. Without the recipient only the first person gets it; with a raw timestamp nothing is ever a duplicate.
6. **Write the in-app record first,** with a delivery state per channel (pending, queued, sent, failed), then queue the push. A retry that meets an existing key, or a sweep, queues the channels still pending instead of stopping; key each job by record and channel so queueing twice is harmless. The record is the truth; push is a best-effort copy.

## Content

- No personal or sensitive data in a push: it shows on a lock screen and passes through a third party. Say what happened; show details after sign-in.
- Links are paths on your own site, never full addresses taken from input.
- Escape user-written text in the in-app list.

## Bulk and scheduled sends

- Run them as a background job that pages through recipients with a cursor, saves it after each batch and can resume. Never loop thousands of sends inside a page request.
- The scheduler records a heartbeat. A runner can stop for days with no error anywhere.

## Devices and keys

- Store one subscription per device. For web push, delete it when the push service answers 404 or 410.
- Generate the web push server key pair once and keep the private key secret. Do not rotate it unless it leaked: each subscription is bound to the public key, so everyone has to subscribe again.

## Switches and limits

- One "push enabled" setting can turn off all push without a deploy, and each rule can be switched off alone.
- Preferences, quiet hours and frequency caps are product decisions: propose a default and ask.

## "The alert did not arrive"

Check in this order and stop at the first "no".

| Check | If not |
|---|---|
| Is there an in-app record? | the event never reached the funnel, or the key was a duplicate |
| Was the rule on? | switched off or filtered |
| Does the recipient have a live subscription and permission? | never subscribed, or removed as gone |
| Was it queued, and for when? | quiet hours, delay, or never queued after the record was written |
| What did the send attempt return? | key, payload or provider error |
| Did the worker or scheduler run lately? | stopped runner |
| Is push enabled globally? | push is disabled globally |
| Does the device allow it? | system settings, battery saving, or a phone that needs the site installed as an app |

A provider accepting a message does not show that anyone saw it. Phone rules for web push change; check the current platform documentation before promising delivery.

## Done means

- One test event gives one record and one push; running it again sends nothing.
- A forced provider error leaves the business action successful.
- With push disabled, no push is sent and the in-app record is still written.

Stop and ask before a send to everyone that has no batch job or no switch, and before rotating keys that did not leak.
