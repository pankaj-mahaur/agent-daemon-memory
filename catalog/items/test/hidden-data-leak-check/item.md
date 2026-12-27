---
name: hidden-data-leak-check
description: "Use when a screen hides answers, hints, paid or role-only content and you need to prove a user cannot read it early in browser developer tools, API responses, page data, storage or bundles."
---
# Hidden data leak check

Read when: a screen keeps answers, hints, locked content or role-limited fields back until a later step.

Hiding something on screen is not privacy. Prove the data has not reached the client before the step that is allowed to reveal it. Run this on your own app, or on a system with a signed scope that is authorised to test.

## Set up

1. Name each protected item and the reveal step (submit, payment, unlock, a role).
2. Where you can, plant a recognisable value in test data, such as a nonsense word, so one search finds it.
3. Open a fresh session with the lowest role and do not perform the reveal step.

## Where to look

| Place | What to check |
|---|---|
| Network | every response body, preloads and prefetches included |
| First HTML | data serialised for hydration by server rendering |
| DOM | hidden and off-screen nodes, collapsed panels, data attributes, comments, accessibility labels |
| Storage | local, session, client database, cookies, service worker caches |
| Code | script bundles, source maps, feature flag payloads |
| Console | logged objects |
| Wrappers | a mobile or desktop shell's own storage |

## How to search

- Search for the planted value and for field names such as `answer`, `correct`, `rationale`, `hint`, `premium`.
- Try encodings: base64 and escaped JSON. An encoded key is still a leak.
- Read list endpoints in full: a screen that shows titles may receive whole records.
- Call the data endpoints directly without doing the step, and again with another user's identifiers.

## Control

After the reveal, the same search must find the value. If it does not, the search is wrong and every earlier "clean" is worthless.

## Common leaks

- Hidden by style or a collapsed component while present in the DOM.
- Scoring in the browser, which puts the key in the browser.
- Unreleased content named or included in a bundle or flag payload.
- Data cached from an earlier role or attempt that survives sign-out.

## Fix direction

- Keys, grading and entitlement stay on the server until the user has submitted or is entitled; send the content only in that response.
- Review after submit is a separate state with its own endpoint.
- Going back or starting a new attempt carries no earlier answers.

## Record

One line per place: checked and clean, leak found (where and what), or not checked. Whether an item is sensitive enough to need server-side gating is a product decision; raise it and do not settle it yourself.
