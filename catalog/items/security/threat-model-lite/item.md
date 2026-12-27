---
name: threat-model-lite
description: "Use when designing a feature that touches data, sign-in, money, uploads or an outside service. Ends in a table of abuse cases with mitigations, a privacy section and tests to write first."
---
# Threat model, lite

One feature, one short note, before any code. It does not replace an audit of what gets built.

## When to use

- A feature touches data, sign-in or money, or adds an endpoint, upload, integration or paid call.

## Not for

- Code that already exists, or a panel review of a diff.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one pass |
| scope | one feature |
| roles | none |
| gate | plan before writing the note; per-action for each accepted risk |
| isolation | none |

1. Name the feature. Read the project's security context note if there is one (stack, boundaries, roles, where secrets live by name, data classes, accepted risks); otherwise ask for these briefly. Show the scope and the plan for the note, then wait for a yes.
2. List the assets (data, money, accounts, paid resources, availability) and the entry points (forms, endpoints, callbacks, uploads, jobs, admin actions).
3. Draw the trust boundaries (browser, proxy, API, database, outside services) and mark where identity, permission and validation happen.
4. For each entry point ask:
   - Who can reach it, and is it authenticated and rate limited?
   - Does it write anything shared, or keyed on a value the client sends?
   - Can one user act on another's record?
   - Can input become a query, command, path, URL or markup?
   - Can a callback or token be replayed?
   - What does each call cost, and what leaks in errors or logs?
5. Rank by likelihood and harm. Give each a mitigation, or propose it as an accepted risk. A person accepts risk, not you: record who and a review date.
6. Privacy: what is collected, one stated purpose and basis per purpose, retention, who receives it, transfers abroad, how people see and delete it (backups and processors included), and the risk to them. This is not legal advice: which law applies is the user's to establish, and high-risk or unclear processing goes to a qualified person.
7. Look for an existing design or threat note for the feature; update it, or agree a path for a new one. Write only that note, with no code change. In it, put the table, then the tests to write first, each failing before the mitigation exists, plus allowed-path tests.

| Asset | Entry point | Boundary | Abuse case | Severity | Mitigation | Test |
|---|---|---|---|---|---|---|

## Stops

- The feature cannot be described in a few sentences: narrow it first.
- A risk has nobody to accept it: list it as open.

## Done means

- Every entry point has a row or a stated reason for none.
- Every mitigation has a test or a named check.
- Open questions are listed.
- Lessons worth keeping are offered at wrap-up.

## Failure modes

- Modelling the whole system, or listing generic threats with no entry point.
- A mitigation that lives only in the UI.
- A fail-closed global gate or shared counter that becomes a denial of service.
- Hiding account existence at the first step of a flow and leaking it at the second.
- Privacy filled in as a form with no answer for retention or deletion.
