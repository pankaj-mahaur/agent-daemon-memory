---
name: onboarding-guide
description: "Use when a newcomer to a repository needs documentation to get productive: an onboarding or getting-started page with the traps, how to set up, run and test, and where things live."
---
# Codebase onboarding guide

Write it only when asked. Its value is what a reader cannot work out from the code; an overview they could read off the tree costs time and helps little.

## Not for

- A how-to, runbook or readme that is not for newcomers. Use <<item:write-doc>>.

## Fill in

Ask who reads it. Newcomer: setup and guardrails. Experienced engineer: pointers to architecture and operations. Contractor: the assigned area and its integration edges.

Update an existing guide instead of writing a second. Read manifests, framework config, entry points, two directory levels (not dependencies or build output), CI config, the environment example and test layout. When config and code disagree, believe the code. With no or shallow history, say conventions from history are unavailable.

- {project}, {reader}: the project name and who the guide is for.
- {purpose}: one to three sentences on what it is and who it serves.
- {tool}, {version}: each prerequisite.
- {command}: a pasteable command.
- {task}, {path}: what someone wants to do and where to go.
- {error}, {logs}: a common failure and where logs are per environment.
- {doc}: link to existing architecture notes.
- {surprise}, {evidence}: odd commands, conventions and traps, including places where the README contradicts the manifest. Each cites a file or output.
- {setup step}, {check}: a step and how to see it worked.
- {unknown}: say what you could not find. Leave accounts, permissions and contacts as blank slots for the team.

## Skeleton

```markdown
# Onboarding: {project} (for {reader})
## What the code does not tell you
- {surprise} (evidence: {evidence})
## What it is
{purpose}
## Setup
Needs: {tool} {version}
1. {setup step}. Check: {check}
## Everyday commands
Run: {command}
Test: {command}
Lint: {command}
Migrate: {command}
Build: {command}
## Where to look
| To change or find | Path |
|---|---|
| {task} | {path} |
## When it breaks
- {error}: first check {check}; logs: {logs}
## Further reading and unknowns
- {doc}
- Unknown: {unknown}
```

Before calling it done, run the setup and everyday commands on a clean checkout; mark any you did not run "not run". A newcomer will trust every command in the guide, so an untested one is worse than a gap.

Run them against a local, disposable database and services. A clean checkout does not protect a shared one: check where the environment file points first. Never run migrate or seed against a shared or live database. Mark what could not be run safely "not run".

List only dependencies that shape how code is written, skip obvious folder names, and do not repeat the README. Add an architecture trace only on request.
