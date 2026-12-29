---
name: build
description: "Plan, build and review a change in its own workspace, then apply it to your tree when the checks pass. Typed only: /{{f}}:build <task>."
argument-hint: "<task>"
context: true
script: build-run
---
# /{{f}}:build: plan → build → review

Task: $ARGUMENTS

{{> rules}}

{{> context}}

{{> mode}}

## Steps

{{> size-up}}

### Plan

Spawn `{{f}}:planner` with the model and effort from your `tier` row. The plan has: goal; parts (owned files, depends on, tier, high-risk, skills, Done-when); risks; assumptions. Planning is read-only. Nobody approves the plan: it goes above the summary, and the work starts.

{{> choices}}

{{> workspace}}

{{> recall}}

### Work

Implement (`implementer`, `balanced`) → verify and write the run's diff (`tester`, `fast`) → review: find, then validate (`reviewer` and `validator`, `deep`) → fix confirmed critical and high findings and verify again. Caps: {{caps}}. Reviewers see only the run's own diff, from the baseline on.

{{> workflow}}

{{> verify-steps}}

{{> finish}}

{{> fallback}}
