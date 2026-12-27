---
name: security-rule-suggestions
description: "Use when adding standing security rules to agent or project instructions. Six short lines on secrets, CORS, authorisation, scanning and fixing causes, offered one at a time for review."
---
# Security rule suggestions

## Rule

Offer these one at a time to the review-gated rule queue, or to the user; add only what is accepted, and skip any the project already states.

1. Send no credential through chat, tickets or plain text. One that was exposed gets revoked and replaced.
2. CORS allows listed origins only. Never echo an unchecked `Origin` header back, above all with credentials.
3. Authorisation denies by default, and each protected action has a test for who is refused.
4. Before you probe, scan, load-test or send test payloads to a host the user does not own, stop and ask; it needs written permission and a stated scope. Normal use, such as package installs, documentation and the project's own API calls, is not covered.
5. A clean automated scan is one input, not proof of safety.
6. Fix a failing CORS, validator or auth check at its cause, keep the check as strict, and add a test that fails without the fix.

## Why

Each line blocks a shortcut that looks harmless while debugging and is hard to undo later: a pasted key stays in history, a widened origin stays in production.

## Exceptions

A public, read-only endpoint with no credentials may allow any origin. None for the other lines; a change to them is the user's decision, recorded with its reason.
