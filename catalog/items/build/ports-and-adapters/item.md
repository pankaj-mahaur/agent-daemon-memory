---
name: ports-and-adapters
description: "Use when business rules are tangled with the database, web framework or a vendor SDK, or a new feature must be testable without them. Draws ports, adapters and one composition root."
---
# Ports and adapters

The rules of the application depend on nothing outside them. Outside code plugs in through interfaces the application owns.

| File | Read when: |
|---|---|
| references/layouts.md | you need folder layout and boundary enforcement for a language |

## When to use

- A rule cannot be tested without a database, server or vendor account.
- A vendor or storage choice may change, or a second entry point (job, command line) needs the same rules.

## Not for

- Replacing a live system piece by piece: use <<item:strangler-migration>>.
- Finding where a codebase should be improved first.
- Plain create, read, update, delete with no rules. The layers cost more than they give.

## Steps

1. Pick one use case, named as a verb and object ("place order"). Write its input and output as plain types, with no request, response or ORM row.
2. List what it needs from outside: load, save, charge, send, clock, id. Declare each as a port: an interface in the application's own words, sized to this use case. A port that mirrors a vendor SDK is not a port.
3. Write the use case against the ports only. It decides; adapters do the talking.
4. Write one adapter per port, plus entry adapters (HTTP, job, command line). Translate types and errors at this edge, so vendor exceptions and rows do not leak inward.
5. Wire them in one composition root at startup. Nothing else constructs adapters.
6. Test the use case with in-memory fakes. Run one shared contract test against the fake and the real adapter: same inputs, same results and errors. Without it the fake drifts and green tests lie.
7. Add an import rule that fails the build when the inner folder imports a framework, ORM or SDK.

In existing code: take one slice that changes often, pin its behaviour with tests, extract the use case, wrap the existing database and vendor calls behind ports, make the old handler delegate to it, then repeat with the next slice.

Transactions are the usual snag: if two writes must commit together, give the use case a unit-of-work port, not a database handle.

## Stops

- The use case has no rule of its own: keep it simple and say so.
- Existing behaviour is untested and the change would move it: pin the behaviour first.

## Done means

- The inner code imports nothing from the outer layers, checked by a rule.
- Each port has a fake and a real adapter passing the same contract test.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- The use case reads the request or returns an ORM row.
- One adapter calls another, so logic moves to the edge.
- A port for every class, which adds files and no seam.
