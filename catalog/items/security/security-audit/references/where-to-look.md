# Where to look

Read when: you need to find where a codebase enforces access.

## By layer

| Layer | Places |
|---|---|
| Edge | proxy rules, request middleware, path matchers |
| Server routes | route handlers, server actions, controllers |
| Permission | permission classes, decorators, guards, policies |
| Input | serializers, schemas, validators |
| Side doors | admin panel, background job consumers, webhooks, export endpoints |

## Traps

- A middleware path matcher that misses a route leaves it open. List all routes and match each against it.
- A server action or internal function exposed to the client is an endpoint. It needs its own check.
- A job consumer often trusts its message. Check who can enqueue.

## Cheap sweeps

Run the dependency audit of the package manager, a secret scanner over the history as well as the working tree, and a static analyser with security rules. Their output is a list of leads; triage each like any other candidate. None of them finds a missing object-level check.
