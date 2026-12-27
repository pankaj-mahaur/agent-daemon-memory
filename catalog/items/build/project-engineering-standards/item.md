---
name: project-engineering-standards
description: "Use when a project's coding rules live in people's heads. A fill-in coding standards document built from what the code does now, each rule marked as enforced by a check, by review or by nothing."
---
# Project engineering standards

One file of the rules this project really follows, each marked with what enforces it. Strength runs: enforced check, rule file, guide, note. Write down what the code does now, not what would be nice, and do not copy another project's standards.

## Fill in

First look for an existing standards or instruction file. Reconcile with it and keep one source of truth.

Read the manifest, build and test scripts, lint and type settings, pipeline definitions and recent review remarks before filling anything.

- {project}: the project name.
- {path}: where this file lives.
- {test}, {lint}, {build}, {typecheck}: commands that exist. Run or look up each; write "none" rather than invent one.
- {area}: take what applies from: code placement, naming, types and boundaries, error handling, data and schema changes, interface and styling, accessibility, performance budgets, security and secrets, testing, scripts, dependencies, documentation, version control and releases.
- {rule}: one line someone can obey or break.
- {by}: check, lint, review or none.
- {where}: the file or command that enforces it.
- {question}: what you could not settle from the repository.

Suggested default for documentation: "Write documents only when asked". Add it as a row only if the user agrees, and set its enforcement to what is really true, otherwise "none".

## Skeleton

```markdown
# Engineering standards: {project}
File: {path}
Test: {test} | Lint: {lint} | Types: {typecheck} | Build: {build}
A rule changes in the same change as the code or check it describes.

## {area}
| Rule | Enforced by | Where |
|---|---|---|
| {rule} | {by} | {where} |

## Before calling work done
Link the checklist for closing one change; do not copy it here.

## Open questions
- {question}
```

Then work through it:

1. Treat every "none" row as a wish: add a check, accept review as the enforcement, or delete the row.
2. A check counts only if it runs in the gate every change passes. Break the rule on a disposable copy and see the check fail before writing "check".
3. Show the draft to the user. It becomes the project's standard only when they approve it; leave unknowns as open questions.

## Stops

- The repository contradicts itself, for example two naming styles: ask which one wins.
- The draft conflicts with an existing instruction file: show both lines and ask.

## Done means

- Every row has an enforcement value and every named command exists.
- Areas that do not apply are removed and open questions are listed.

## Failure modes

- A long file nobody reads: keep a row to one line and link out for detail.
- A history of past bugs grows inside it: keep that in a separate list.
