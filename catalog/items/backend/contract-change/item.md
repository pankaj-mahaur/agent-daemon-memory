---
name: contract-change
description: "Use when an API field, schema or shared type is added, renamed, retyped or removed. Traces every writer and reader, then sets the compatibility plan and rollout order."
---

# Contract change

## When to use

- A request or response field is added, renamed, retyped or removed.
- A shared type or schema file changes, or a fixture or mock may be hiding a break.

## Not for

- Shaping a new endpoint: that is API design.
- A database column that no consumer sees.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | standard |
| scope | one contract change |
| roles | none |
| gate | plan before editing |
| isolation | a branch |

Also settle: {test command}. Ask once where the specification, schemas, shared types and fixtures live.

1. State the change: field, old and new type, required or optional, what null means, and any change of meaning.
2. Trust what executes. Schemas, tests and migrations outrank prose documents; report where they disagree.
3. Trace the chain and list each hit with file and line: specification, writer, request and response schemas, shared or generated types, serialisers, fixtures and mocks, migration, tests, and every consumer (web, mobile, workers, other services, scripts, exports, third parties). Search field and type names, including string keys.
4. Also check stored or queued payloads in the old shape that new code will read.
5. Class every consumer twice: tolerant (ignores unknown fields) or strict (closed schema, exhaustive switch); deployed with the producer or on its own schedule. Adding a field is safe only if the readers say so.
6. Note whether the schema is closed (no extra properties, all required) or open. Closed catches typos but breaks strict readers on any addition. Follow the project and say which.
7. Plan compatibility: add beside, do not modify. Version only when it cannot be additive. Order the rollout by direction. Data the service sends out: loosen or update strict readers, then the writer adds; to remove, readers stop first, then the writer removes. Data it takes in (request fields, queued payloads): the receiver accepts the new field first, then senders send it; to remove, senders stop, then the receiver drops it. Treat a rename or retype as add, move, remove, and enforce "required" only after every sender supplies the field.
8. Recheck ownership checks, input size bounds, idempotency, and that public responses carry no server-only field.
9. Show the user the consumer table, the compatibility plan and the rollout order, and edit only after they agree.
10. Update every place and regenerate clients. Validate every fixture and mock against the new schema: a test that passes on a stale fixture proves nothing.
11. Add or update a contract test that lists the response fields, then run {test command} and the type build.
12. Report the results against that table and plan, the final rollout order, and what you could not see. Draft any heads-up to another team; do not send it.

Read when: you are reviewing someone's API change: `references/review-lens.md`.

Read when: others build from a delivery API, snapshot or static export: `references/published-output-proof.md`.

## Stops

- A consumer you cannot inspect may be strict: ask who owns it before shipping.
- A removal while old clients may still be installed: ask the user.
- Sources of truth disagree on the current shape: report it and ask which wins.

## Done means

- Every hit is updated or marked not affected, with evidence.
- Tests and type build pass, and the rollout order is written.
- Lessons went to wrap-up.

## Failure modes

- Types updated, but not mocks, serialisers or string-keyed access.
- A generated client not regenerated, so the build passes on old types.
- The producer removes a field while an old mobile build still reads it.
