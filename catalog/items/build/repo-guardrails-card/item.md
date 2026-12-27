---
name: repo-guardrails-card
description: "Use when a repository needs one short page of what must never break: critical rules, hands-off paths, what a push deploys, actions that wait for a yes, and the command that confirms it."
---
# Repo guardrails card

One page an agent or a new teammate reads before any change. It holds only limits whose breach costs something real. How-to detail and style rules live elsewhere.

## Fill in

Read the project instruction file, CI and deploy config and protected areas first. Put the card where the project keeps agent instructions; extend an existing one, never overwrite. Ask the user for every limit you cannot read from the files.

- {project} and {what it is}: one line, plus the framing that must not drift.
- {rule}, {why}: at most six. Each names behaviour that must not change and the harm if it does.
- {path}, {reason}: hands-off files or folders. Check that each one exists. Typical ones: safety thresholds, model or prompt config, shipped migrations.
- {plan triggers}: changes that need a written plan and a yes first, such as many files, schema, or any hands-off path.
- {deploy effect}: what a commit or push sets off, read from the pipeline. "Push to this branch deploys production" is the line that matters most.
- {ask first}: actions that always wait, such as commit, push, dependency change, migration on a shared database, bypassing hooks.
- {check command}: the command that must pass, run by whoever claims done.
- {audit question}: up to five yes or no questions on inputs, secrets in logs, response shapes, swallowed errors and other clients. Word each so that yes is the passing answer: "Are logs free of secrets and personal data?"

## Skeleton

```markdown
# {project}: guardrails

{what it is}

## Critical rules
1. {rule}. Why: {why}

## Do not edit without an explicit yes
- {path}: {reason}

## Plan first
{plan triggers}

## Ask before
{ask first}
Deploy effect: {deploy effect}

## Memory and notes
They record a past state. When they disagree with the code, the code wins: fix the note.

## Done check
- [ ] {check command} passed, output seen
- [ ] {audit question}
Any "no" means the change is not done.
```

Keep the card under about 60 lines. A rule nobody can check or that never decided anything gets cut. A limit that must never fail also needs a hook or branch protection: text only asks.
