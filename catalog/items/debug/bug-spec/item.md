---
name: bug-spec
description: "Use when a reproduced bug needs a written fix plan before code changes. A skeleton for the cause and its evidence, the smallest fix, the failing test, the proof and the stop conditions."
---
# Bug fix spec

A bug report says what happens. This says why, what changes, and what will prove it. It installs as a new file at `docs/templates/bug-spec.md` and never replaces an existing one.

Write the cause before the fix. If you cannot state it in one sentence with something you observed, you are still diagnosing.

A one-line cause with a one-line fix needs only the symptom, expected behaviour, cause, test and proof fields.

Before the fix, fill everything down to Risk and write the failing test. Until the fix has run, {proof} holds the planned steps and "not run yet", then the observed result.

## Fill in

- {symptom}: what goes wrong, with a link to the report
- {expected}: what should happen instead, and where that is stated
- {reproduction}: the command or steps that show it, and how often it does
- {root cause}: one sentence naming the code, data or setting and why it produces the symptom
- {evidence}: the output, stored value or line that shows it
- {ruled out}: each other explanation and what disproved it; check in this order: services up, data present, cache stale, request right, code wrong
- {fix}: the smallest change at the cause, not where the error surfaced
- {not changing}: what stays as it is, on purpose
- {risk}: who else calls this, and what could break
- {failing test}: the test added before the fix, its failing output
- {proof}: the original steps run again on the running system, and the result
- {siblings}: the same pattern found elsewhere, listed for a decision and not fixed here

## Skeleton

```markdown
# Fix: {symptom}
## Reproduction
{reproduction}
Expected: {expected}
## Root cause
{root cause}
Evidence: {evidence}
Ruled out: {ruled out}
## Change
Fix: {fix}
Not changing: {not changing}
Risk: {risk}
## Proof
Failing test first: {failing test}
In the running system: {proof}
## Same pattern elsewhere
{siblings}
## Stop and ask if
- it cannot be reproduced
- two explanations for the same line have been disproved
- the fix needs a schema, dependency or deployment change
- the fix would loosen a security or validation check, or swallow the error
```

If production is failing for users now, restore service first and write this afterwards.
