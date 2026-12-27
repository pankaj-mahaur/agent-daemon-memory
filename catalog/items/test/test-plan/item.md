---
name: test-plan
description: "Use when planning how to test a feature, screen or bug fix: scenarios ranked by risk, edge cases, the kind of check for each, what stays untested and the proof a reviewer can see."
---
# Test plan

One plan per change. It plans and runs nothing: no case counts as passed until you have seen its output. Save it as a new file such as `docs/test-plans/<change>.md`; look for an existing plan for the same change first and update that one.

## Fill in

- {change summary}: what changes, and which parts and boundaries it touches.
- {risks}: what could break, ordered by damage and likelihood. Ask about data loss, access control, money, the main user flows, and parts that work alone but break together.
- {technique per risk}: one choice and why. Unit for branching, parsing and validation. Integration for queries, handlers, middleware order and files, with a real test database and only the outside service faked. Contract when two sides must agree on a shape. End to end for critical flows. Regression for every fixed bug, seen failing before the fix. Manual for look and feel, hardware and third-party consoles.
- {cases}: id, setup, action, expected result, what is faked and so not proven. Put the id in the test name, so a case with no test, or a test with no case, shows. Beside the normal case list empty, very long, duplicate, missing, not allowed, dependency down and sent twice.
- {not tested}: each gap with its reason, and who accepted the risk. Trivial glue, types and generated code go here on purpose.
- {evidence}: per claim, who ran it and what kind of proof (read, simulated, observed, reviewed, real service), or blocked.
- {commands}: the exact commands, taken from the project's own configuration.
- {gated run}: only for a feature behind a chain of events.

## Skeleton

```markdown
# Test plan: {change summary}
## Risks, highest first
| Risk | Technique and why |
|---|---|
| {risks} | {technique per risk} |
## Cases
| Id | Setup | Action | Expected | Faked, so not proven |
|---|---|---|---|---|
{cases}
## Not tested
{not tested}
## Commands
{commands}
## Results
| Claim | Who and what proof |
|---|---|
{evidence}
## Gated feature run
{gated run}
```

A case has to be seen failing once: run it before the fix, or break the code on a copy. Assert what a caller sees or what is stored, not which internal function ran. No case may depend on test order, the clock or left-over data.

### Filled example

```markdown
# Test plan: password reset by email link
## Risks, highest first
| Risk | Technique and why |
|---|---|
| A used or old link still works | integration: real database |
| The page reveals who has an account | integration: compare replies |
## Cases
| Id | Setup | Action | Expected | Faked, so not proven |
|---|---|---|---|---|
| T1 | fresh link | submit new password | changed, link dead | mail |
| T2 | same link again | submit | refused, password same | mail |
| T3 | unknown address | request | same reply as known | mail |
## Not tested
Real mail delivery: no sending credential here.
## Commands
`npm test`, copied from the project's configuration.
## Results
| Claim | Who and what proof |
|---|---|
| T1 to T3 pass | not run yet, no proof |
| Mail arrives | blocked: no sending credential |
```

### Gated feature run

- Preconditions: accounts, flags, data, services.
- Identity: how you know this is the feature under test and not another with the same label.
- Chain: each trigger with the event it must produce (log line, request, stored state).
- A path with no live cloud credential (fake or local stand-in) and what it cannot prove.
- Table of symptom, likely cause, first check. Read the configuration before any retry, and name the failing step when you report.

The costly mistake is an empty "Not tested": readers take it to mean everything was tested. A plan with no expected results, or with a risk that has no case, cannot fail.
