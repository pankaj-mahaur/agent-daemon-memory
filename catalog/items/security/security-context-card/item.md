---
name: security-context-card
description: "Use when each security review starts by rediscovering the system: write stack, trust boundaries, access rules, secret names and accepted risks once."
---
# Security context card

One page of facts that a review or threat model reads first. It records how the system is meant to be protected and which risks someone chose to live with. It is not a list of findings.

Look for an existing card or a security section in the project's docs first and extend that. If there is none, save this as `docs/security-context.md`. Write `unknown` rather than guessing: a wrong boundary makes a review skip the part that matters.

The card also shows an attacker where to look. If the repository is public or shared outside the team, keep the card in a private place and put only a link to it in the repository.

Record secret names and where they live, never values. A card that holds a value is itself a leak: rotate that secret.

## Fill in

- {checked date}: when the facts were last confirmed
- {reviewed by}: who confirms the card and the next date
- {stack}: languages, frameworks and data stores, with major versions
- {hosting}: where it runs and who operates it
- {data}: the sensitive data held and where
- {entry points}: public routes, webhooks, uploads, queues, admin tools
- {boundaries}: each place data crosses from less trusted to more trusted
- {sign-in}: how people and services prove identity, and session lifetime
- {access rule}: where authorisation is enforced and who can reach other users' data
- {secrets}: names, store and who can read them
- {outside services}: third parties that receive data
- {risk}: one accepted risk, in words a new reader understands
- {why}: why it was accepted, and what limits it now
- {owner}: the person who accepted it
- {review date}: when the choice is looked at again
- {out of scope}: what reviews of this project should not cover, and why

## Skeleton

```text
# Security context
Checked: {checked date}   Reviewed by: {reviewed by}
Stack: {stack}
Hosting: {hosting}
Sensitive data: {data}
Entry points: {entry points}
Trust boundaries:
- {boundaries}
Sign-in: {sign-in}
Access rule: {access rule}
Secrets (names only): {secrets}
Outside services: {outside services}
Accepted risks:
| Risk | Why, and what limits it | Accepted by | Review by |
| {risk} | {why} | {owner} | {review date} |
Out of scope: {out of scope}
```

Add one row per risk. A row without a named person or a date is an open risk, not an accepted one. When a review date has passed, ask again instead of treating it as settled. Change the card in the same commit that adds an entry point, a data store or an outside service.
